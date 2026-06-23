const fs = require('fs');
const path = require('path');
const db = require('./database');

const srcPath = '/home/swyanswartz/.gemini/antigravity/brain/fa83c5c9-c66c-4480-8ee1-3c9d46e8c5a5/sunset_mountains_1782145615872.png';
const destDir = path.join(__dirname, 'uploads');
const destPath = path.join(destDir, 'sunset_mountains.png');

async function seed() {
  try {
    if (!fs.existsSync(srcPath)) {
      console.error('Source image not found at:', srcPath);
      process.exit(1);
    }

    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }

    fs.copyFileSync(srcPath, destPath);
    const stats = fs.statSync(destPath);

    // Insert record
    const result = await db.run(
      'INSERT INTO images (original_filename, current_filename, file_path, file_size) VALUES (?, ?, ?, ?)',
      ['sunset_mountains.png', 'Cyberpunk Neon City.png', '/uploads/sunset_mountains.png', stats.size]
    );

    console.log('Successfully seeded database with image ID:', result.id);
    process.exit(0);
  } catch (err) {
    console.error('Error during seeding:', err);
    process.exit(1);
  }
}

seed();
