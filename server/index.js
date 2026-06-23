const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('./database');
const { ZipArchive } = require('archiver');
const { Jimp } = require('jimp');

// Helper to apply transformations (rotation/flip) to an image file and return the transformed buffer
async function getTransformedImageBuffer(filePath, rotation, flipH, flipV) {
  const fileBuffer = fs.readFileSync(filePath);
  if (!rotation && !flipH && !flipV) {
    return fileBuffer;
  }

  try {
    const image = await Jimp.read(fileBuffer);
    
    // Apply flip (mirror) in Jimp v1+ using options object
    if (flipH || flipV) {
      image.flip({ horizontal: !!flipH, vertical: !!flipV });
    }

    // Apply rotation (CSS rotates clockwise; Jimp rotates counter-clockwise. Negate degree value.)
    if (rotation) {
      image.rotate(-rotation);
    }

    // Get buffer using original MIME type
    const mimeType = image.mime || 'image/jpeg';
    return await image.getBuffer(mimeType);
  } catch (error) {
    console.error('Error applying transformations in Jimp:', error);
    return fileBuffer; // fallback to original file buffer
  }
}

const app = express();
const PORT = process.env.PORT || 5000;

// Enable CORS and JSON parsing
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Ensure uploads folder exists
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Serve uploaded files statically
app.use('/uploads', express.static(uploadsDir));

// Multer storage configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    // Generate a unique filename using timestamp and random number
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    // Extract original extension
    const ext = path.extname(file.originalname);
    cb(null, file.fieldname + '-' + uniqueSuffix + ext);
  }
});

const upload = multer({ storage });

// API Endpoints

// 1. Get all images
app.get('/api/images', async (req, res) => {
  try {
    const images = await db.all('SELECT * FROM images ORDER BY uploaded_at DESC');
    res.json(images);
  } catch (error) {
    console.error('Error fetching images:', error);
    res.status(500).json({ error: 'Failed to fetch images' });
  }
});

// 2. Upload images (single or multiple)
app.post('/api/images/upload', upload.array('images'), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' });
    }

    const insertedImages = [];
    for (const file of req.files) {
      const originalName = file.originalname;
      const currentName = file.originalname;
      // Store the relative URL to access the image
      const filePath = `/uploads/${file.filename}`;
      const fileSize = file.size;

      const result = await db.run(
        'INSERT INTO images (original_filename, current_filename, file_path, file_size) VALUES (?, ?, ?, ?)',
        [originalName, currentName, filePath, fileSize]
      );

      insertedImages.push({
        id: result.id,
        original_filename: originalName,
        current_filename: currentName,
        file_path: filePath,
        file_size: fileSize
      });
    }

    res.status(201).json({
      message: 'Files uploaded successfully',
      images: insertedImages
    });
  } catch (error) {
    console.error('Error uploading images:', error);
    res.status(500).json({ error: 'Failed to upload images' });
  }
});

// 3. Rename an image
app.put('/api/images/:id/rename', async (req, res) => {
  const { id } = req.params;
  const { current_filename } = req.body;

  if (!current_filename || current_filename.trim() === '') {
    return res.status(400).json({ error: 'Filename cannot be empty' });
  }

  try {
    // Get the current file details from the database
    const image = await db.get('SELECT * FROM images WHERE id = ?', [id]);
    if (!image) {
      return res.status(404).json({ error: 'Image not found' });
    }

    // Preserve original extension if user didn't specify one
    let targetName = current_filename.trim();
    const originalExt = path.extname(image.original_filename);
    const newExt = path.extname(targetName);

    if (originalExt && !newExt) {
      targetName += originalExt;
    }

    await db.run('UPDATE images SET current_filename = ? WHERE id = ?', [targetName, id]);
    
    // Retrieve updated image
    const updatedImage = await db.get('SELECT * FROM images WHERE id = ?', [id]);
    res.json({ message: 'Image renamed successfully', image: updatedImage });
  } catch (error) {
    console.error('Error renaming image:', error);
    res.status(500).json({ error: 'Failed to rename image' });
  }
});

// Replace image file
app.put('/api/images/:id/replace', async (req, res) => {
  const { id } = req.params;
  const { imageBase64 } = req.body;

  if (!imageBase64) {
    return res.status(400).json({ error: 'Image data is required' });
  }

  try {
    const image = await db.get('SELECT * FROM images WHERE id = ?', [id]);
    if (!image) {
      return res.status(404).json({ error: 'Image not found' });
    }

    const filename = path.basename(image.file_path);
    const physicalPath = path.join(uploadsDir, filename);

    const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, "");
    const buffer = Buffer.from(base64Data, 'base64');
    
    fs.writeFileSync(physicalPath, buffer);

    const newSize = buffer.length;
    await db.run('UPDATE images SET file_size = ? WHERE id = ?', [newSize, id]);
    
    const updatedImage = await db.get('SELECT * FROM images WHERE id = ?', [id]);
    res.json({ message: 'Image updated successfully', image: updatedImage });
  } catch (error) {
    console.error('Error replacing image:', error);
    res.status(500).json({ error: 'Failed to replace image' });
  }
});

// 4. Delete an image
app.delete('/api/images/:id', async (req, res) => {
  const { id } = req.params;

  try {
    const image = await db.get('SELECT * FROM images WHERE id = ?', [id]);
    if (!image) {
      return res.status(404).json({ error: 'Image not found' });
    }

    // Resolve file path to delete from physical storage
    const filename = path.basename(image.file_path);
    const physicalPath = path.join(uploadsDir, filename);

    // Delete file from disk if it exists
    if (fs.existsSync(physicalPath)) {
      fs.unlinkSync(physicalPath);
    }

    // Delete from database
    await db.run('DELETE FROM images WHERE id = ?', [id]);

    res.json({ message: 'Image deleted successfully' });
  } catch (error) {
    console.error('Error deleting image:', error);
    res.status(500).json({ error: 'Failed to delete image' });
  }
});

// 6. Delete all images
app.delete('/api/images', async (req, res) => {
  try {
    const images = await db.all('SELECT * FROM images');
    for (const image of images) {
      const filename = path.basename(image.file_path);
      const physicalPath = path.join(uploadsDir, filename);
      if (fs.existsSync(physicalPath)) {
        fs.unlinkSync(physicalPath);
      }
    }
    await db.run('DELETE FROM images');
    res.json({ message: 'All images deleted successfully' });
  } catch (error) {
    console.error('Error deleting all images:', error);
    res.status(500).json({ error: 'Failed to delete all images' });
  }
});

// 5. Export all images in a ZIP archive (preserving their renamed current filenames)
app.get('/api/images/export', async (req, res) => {
  try {
    const images = await db.all('SELECT * FROM images');
    if (images.length === 0) {
      return res.status(404).json({ error: 'No images to export' });
    }

    // Set download headers
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename=images_export.zip');

    const archive = new ZipArchive({
      zlib: { level: 9 } // Maximum compression
    });

    // Stream the ZIP straight to the client
    archive.pipe(res);

    for (const image of images) {
      const fileNameOnDisk = path.basename(image.file_path);
      const filePathOnDisk = path.join(uploadsDir, fileNameOnDisk);

      if (fs.existsSync(filePathOnDisk)) {
        if (image.rotation || image.flip_h || image.flip_v) {
          // Dynamically apply rotation/flip and append transformed buffer
          const buffer = await getTransformedImageBuffer(
            filePathOnDisk,
            image.rotation || 0,
            image.flip_h || 0,
            image.flip_v || 0
          );
          archive.append(buffer, { name: image.current_filename });
        } else {
          // If no transformations, stream the original file directly (faster)
          archive.file(filePathOnDisk, { name: image.current_filename });
        }
      }
    }

    await archive.finalize();
  } catch (error) {
    console.error('Error exporting zip:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to create zip file' });
    }
  }
});

// 7. Update image transformations (rotation, flip_h, flip_v)
app.put('/api/images/:id/transform', async (req, res) => {
  const { id } = req.params;
  const { rotation, flip_h, flip_v } = req.body;

  try {
    const image = await db.get('SELECT * FROM images WHERE id = ?', [id]);
    if (!image) {
      return res.status(404).json({ error: 'Image not found' });
    }

    await db.run(
      'UPDATE images SET rotation = ?, flip_h = ?, flip_v = ? WHERE id = ?',
      [rotation ?? 0, flip_h ? 1 : 0, flip_v ? 1 : 0, id]
    );

    const updatedImage = await db.get('SELECT * FROM images WHERE id = ?', [id]);
    res.json({ message: 'Transformations updated successfully', image: updatedImage });
  } catch (error) {
    console.error('Error updating transformations:', error);
    res.status(500).json({ error: 'Failed to update transformations' });
  }
});

// 8. Download a specific image (applying transformations on-the-fly)
app.get('/api/images/:id/download', async (req, res) => {
  const { id } = req.params;
  try {
    const image = await db.get('SELECT * FROM images WHERE id = ?', [id]);
    if (!image) {
      return res.status(404).json({ error: 'Image not found' });
    }

    const filename = path.basename(image.file_path);
    const physicalPath = path.join(uploadsDir, filename);

    if (!fs.existsSync(physicalPath)) {
      return res.status(404).json({ error: 'File not found on disk' });
    }

    // Apply transformations
    const buffer = await getTransformedImageBuffer(
      physicalPath,
      image.rotation || 0,
      image.flip_h || 0,
      image.flip_v || 0
    );

    const mimeType = image.file_path.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${image.current_filename}"`);
    res.send(buffer);
  } catch (error) {
    console.error('Error downloading image:', error);
    res.status(500).json({ error: 'Failed to download image' });
  }
});

// ----------------------------------------------------
// Excel Management Endpoints
// ----------------------------------------------------

// List all Excel files
app.get('/api/excel', async (req, res) => {
  try {
    const files = await db.all('SELECT id, filename, original_filename, headers, uploaded_at FROM excel_files ORDER BY uploaded_at DESC');
    const parsedFiles = files.map(file => ({
      id: file.id,
      filename: file.filename,
      original_filename: file.original_filename,
      headers: JSON.parse(file.headers || '[]'),
      uploaded_at: file.uploaded_at
    }));
    res.json(parsedFiles);
  } catch (error) {
    console.error('Error listing excel files:', error);
    res.status(500).json({ error: 'Failed to list excel files' });
  }
});

// Get a single Excel file details
app.get('/api/excel/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const file = await db.get('SELECT * FROM excel_files WHERE id = ?', [id]);
    if (!file) {
      return res.status(404).json({ error: 'Excel file not found' });
    }
    res.json({
      id: file.id,
      filename: file.filename,
      original_filename: file.original_filename,
      headers: JSON.parse(file.headers || '[]'),
      data: JSON.parse(file.data || '[]'),
      uploaded_at: file.uploaded_at
    });
  } catch (error) {
    console.error('Error fetching excel file:', error);
    res.status(500).json({ error: 'Failed to fetch excel file' });
  }
});

// Upload and save Excel file JSON
app.post('/api/excel', async (req, res) => {
  const { filename, headers, data } = req.body;
  if (!filename || !headers || !data) {
    return res.status(400).json({ error: 'Filename, headers and data are required' });
  }
  try {
    const result = await db.run(
      'INSERT INTO excel_files (filename, original_filename, headers, data) VALUES (?, ?, ?, ?)',
      [filename, filename, JSON.stringify(headers), JSON.stringify(data)]
    );
    res.status(201).json({
      message: 'Excel file saved successfully',
      id: result.id,
      filename,
      original_filename: filename,
      headers,
      data
    });
  } catch (error) {
    console.error('Error saving excel file:', error);
    res.status(500).json({ error: 'Failed to save excel file' });
  }
});

// Rename an Excel file
app.put('/api/excel/:id/rename', async (req, res) => {
  const { id } = req.params;
  const { filename } = req.body;
  if (!filename) {
    return res.status(400).json({ error: 'Filename is required' });
  }
  try {
    const result = await db.run('UPDATE excel_files SET filename = ? WHERE id = ?', [filename, id]);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Excel file not found' });
    }
    res.json({ message: 'Excel file renamed successfully', filename });
  } catch (error) {
    console.error('Error renaming excel file:', error);
    res.status(500).json({ error: 'Failed to rename excel file' });
  }
});

// Delete an Excel file
app.delete('/api/excel/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const result = await db.run('DELETE FROM excel_files WHERE id = ?', [id]);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Excel file not found' });
    }
    res.json({ message: 'Excel file deleted successfully' });
  } catch (error) {
    console.error('Error deleting excel file:', error);
    res.status(500).json({ error: 'Failed to delete excel file' });
  }
});

// Start the server
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
