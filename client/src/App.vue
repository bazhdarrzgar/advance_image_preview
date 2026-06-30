<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';

import * as XLSX from 'xlsx';
import Fuse from 'fuse.js';
import ImageEditorModal from './components/ImageEditorModal.vue';

// Configuration
const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:3000' : '');

// State
const images = ref([]);
const selectedImage = ref(null);
const searchQuery = ref('');
const sortBy = ref('date_desc');
const editFilename = ref('');
const isUploading = ref(false);
const isDragOver = ref(false);
const notification = ref(null);

// Excel Rename State
const renameMode = ref('excel');
const excelData = ref([]);
const excelHeaders = ref([]);
const selectedExcelColumn = ref('');
const excelFileUploaded = ref(false);
const excelFileName = ref('');
const excelSearchQuery = ref('');
const showExcelSuggestions = ref(false);
const excelFileInput = ref(null);

// Excel Database State
const excelFilesList = ref([]);
const selectedExcelFileId = ref(null);
const isRenamingExcel = ref(false);
const editExcelName = ref('');

// Image Manipulation State
const zoom = ref(1);
const rotation = ref(0);
const flipH = ref(false);
const flipV = ref(false);
const panX = ref(0);
const panY = ref(0);
const isPanning = ref(false);
const startPanX = ref(0);
const startPanY = ref(0);

const showImageEditor = ref(false);

const saveEditedImage = async (dataUrl) => {
  if (!selectedImage.value) return;
  try {
    const res = await fetch(`${API_URL}/api/images/${selectedImage.value.id}/replace`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: dataUrl })
    });
    if (!res.ok) throw new Error('Failed to save edited image');
    const data = await res.json();
    
    // Update image path with a cache buster so it reloads
    const index = images.value.findIndex(img => img.id === selectedImage.value.id);
    if (index !== -1) {
      images.value[index] = data.image;
      images.value[index].file_path += `?t=${Date.now()}`;
    }
    selectedImage.value = { ...data.image, file_path: data.image.file_path + `?t=${Date.now()}` };
    showImageEditor.value = false;
    showNotification('Image edited successfully');
  } catch (err) {
    showNotification('Error saving image edit', 'error');
  }
};

// Image dimensions loaded dynamically
const imgNaturalWidth = ref(0);
const imgNaturalHeight = ref(0);

// DOM Refs
const fileInput = ref(null);
const folderInput = ref(null);
const searchInput = ref(null);
const mainViewer = ref(null);
const manualRenameInput = ref(null);
const excelRenameInput = ref(null);

// Notification Helper
const showNotification = (message, type = 'success') => {
  notification.value = { message, type };
  setTimeout(() => {
    notification.value = null;
  }, 4000);
};

// Formatting helpers
const formatSize = (bytes) => {
  if (!bytes) return 'Unknown size';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

const formatDate = (dateStr) => {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

// Fuzzy match algorithm
const fuzzyMatch = (text, query) => {
  if (!query) return true;
  text = text.toLowerCase();
  query = query.toLowerCase();
  
  let textIdx = 0;
  let queryIdx = 0;
  
  while (textIdx < text.length && queryIdx < query.length) {
    if (text[textIdx] === query[queryIdx]) {
      queryIdx++;
    }
    textIdx++;
  }
  return queryIdx === query.length;
};

// Highlight matched characters for the sidebar display
const getFuzzyHighlighted = (text, query) => {
  if (!query) return text;
  
  const textLower = text.toLowerCase();
  const queryLower = query.toLowerCase();
  
  let result = '';
  let queryIdx = 0;
  
  for (let i = 0; i < text.length; i++) {
    if (queryIdx < query.length && textLower[i] === queryLower[queryIdx]) {
      result += `<span class="fuzzy-match">${text[i]}</span>`;
      queryIdx++;
    } else {
      result += text[i];
    }
  }
  return result;
};

const getFilenameWithoutExt = (filename) => {
  if (!filename) return '';
  const extIdx = filename.lastIndexOf('.');
  return extIdx !== -1 ? filename.substring(0, extIdx) : filename;
};

// Fuse.js search engine instance for images
const fuseImages = computed(() => {
  if (images.value.length === 0) return null;
  return new Fuse(images.value, {
    threshold: 0.4,
    keys: ['current_filename']
  });
});

// Computed list of filtered images
const filteredImages = computed(() => {
  let result = [];
  const query = searchQuery.value.trim();
  
  if (!query) {
    result = [...images.value];
  } else if (fuseImages.value) {
    result = fuseImages.value.search(query).map(r => r.item);
  }

  if (sortBy.value === 'name_asc') {
    result.sort((a, b) => (a.current_filename || '').localeCompare(b.current_filename || ''));
  } else if (sortBy.value === 'name_desc') {
    result.sort((a, b) => (b.current_filename || '').localeCompare(a.current_filename || ''));
  } else if (sortBy.value === 'date_asc') {
    result.sort((a, b) => new Date(a.uploaded_at).getTime() - new Date(b.uploaded_at).getTime());
  } else if (sortBy.value === 'date_desc') {
    result.sort((a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime());
  }
  
  return result;
});

// Check if current edit filename is different from DB filename
const hasUnsavedChanges = computed(() => {
  if (!selectedImage.value) return false;
  const currentWithoutExt = getFilenameWithoutExt(selectedImage.value.current_filename);
  return editFilename.value.trim() !== currentWithoutExt;
});

// Computed Excel names list from chosen column
const excelNamesList = computed(() => {
  if (!excelFileUploaded.value || !selectedExcelColumn.value) return [];
  const col = selectedExcelColumn.value;
  const names = excelData.value
    .map(row => String(row[col] || '').trim())
    .filter(Boolean);
  return [...new Set(names)]; // Unique values
});

// Fuse.js search engine instance for Excel names
const fuseExcel = computed(() => {
  if (excelNamesList.value.length === 0) return null;
  return new Fuse(excelNamesList.value, {
    threshold: 0.4,
    distance: 100
  });
});

// Filtered Excel names using fuzzy search
const filteredExcelNamesList = computed(() => {
  const query = excelSearchQuery.value.trim();
  if (!query) return excelNamesList.value.slice(0, 100); // Top 100 by default
  if (!fuseExcel.value) return [];
  return fuseExcel.value.search(query).map(r => r.item).slice(0, 50); // Limit to 50 for performance
});

// Actions

// Fetch images from API
const fetchImages = async () => {
  try {
    const res = await fetch(`${API_URL}/api/images`);
    if (!res.ok) throw new Error('Failed to fetch');
    const data = await res.json();
    images.value = data;
    
    // Auto-select first image if none is selected
    if (data.length > 0 && !selectedImage.value) {
      selectImage(data[0]);
    }
  } catch (error) {
    console.error('Error loading images:', error);
    showNotification('Could not load images from server', 'error');
  }
};

// Select an image
const selectImage = (image) => {
  selectedImage.value = image;
  editFilename.value = image ? getFilenameWithoutExt(image.current_filename) : '';
  excelSearchQuery.value = ''; // Reset Excel search query when image changes
  if (image) {
    zoom.value = 1;
    rotation.value = image.rotation || 0;
    flipH.value = !!image.flip_h;
    flipV.value = !!image.flip_v;
    panX.value = 0;
    panY.value = 0;
  } else {
    zoom.value = 1;
    rotation.value = 0;
    flipH.value = false;
    flipV.value = false;
    panX.value = 0;
    panY.value = 0;
  }
};

// Handle selecting files
const triggerFileInput = () => {
  fileInput.value.click();
};

const triggerFolderInput = () => {
  folderInput.value.click();
};

const handleFileSelect = (event) => {
  const files = Array.from(event.target.files);
  if (files.length > 0) {
    uploadFiles(files);
  }
};

const handleFolderSelect = (event) => {
  const files = Array.from(event.target.files).filter(file => 
    file.type.startsWith('image/')
  );
  if (files.length > 0) {
    uploadFiles(files);
  } else {
    showNotification('No image files found in the folder.', 'warning');
  }
};

// Advanced drag and drop directory and file traversal
const traverseFileTree = (item) => {
  return new Promise((resolve) => {
    if (item.isFile) {
      item.file((file) => {
        if (file.type.startsWith('image/')) {
          resolve([file]);
        } else {
          resolve([]);
        }
      });
    } else if (item.isDirectory) {
      const dirReader = item.createReader();
      const readEntries = () => {
        dirReader.readEntries(async (entries) => {
          if (entries.length === 0) {
            resolve([]);
          } else {
            const filesPromises = entries.map(entry => traverseFileTree(entry));
            const filesArrays = await Promise.all(filesPromises);
            resolve(filesArrays.flat());
          }
        });
      };
      readEntries();
    } else {
      resolve([]);
    }
  });
};

const handleDragOver = (event) => {
  event.preventDefault();
  isDragOver.value = true;
};

const handleDragLeave = () => {
  isDragOver.value = false;
};

const handleDrop = async (event) => {
  event.preventDefault();
  isDragOver.value = false;
  
  const items = event.dataTransfer.items;
  if (!items) return;
  
  isUploading.value = true;
  const promises = [];
  
  for (let i = 0; i < items.length; i++) {
    const item = items[i].webkitGetAsEntry();
    if (item) {
      promises.push(traverseFileTree(item));
    }
  }
  
  try {
    const results = await Promise.all(promises);
    const files = results.flat();
    if (files.length > 0) {
      await uploadFiles(files);
    } else {
      showNotification('No valid images found in drop.', 'warning');
      isUploading.value = false;
    }
  } catch (error) {
    console.error('Drag and drop error:', error);
    showNotification('Failed to parse dropped items', 'error');
    isUploading.value = false;
  }
};

// Upload file list to backend in chunks to prevent server crashes/memory issues
const uploadFiles = async (files) => {
  isUploading.value = true;
  
  const chunkSize = 10;
  let uploadedCount = 0;
  let firstUploadedImage = null;
  
  try {
    for (let i = 0; i < files.length; i += chunkSize) {
      const chunk = files.slice(i, i + chunkSize);
      const formData = new FormData();
      chunk.forEach((file) => {
        formData.append('images', file);
      });
      
      showNotification(`Uploading images ${i + 1} to ${Math.min(i + chunkSize, files.length)} of ${files.length}...`);
      
      const res = await fetch(`${API_URL}/api/images/upload`, {
        method: 'POST',
        body: formData
      });
      
      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || 'Upload failed');
      }
      
      const data = await res.json();
      uploadedCount += data.images.length;
      if (!firstUploadedImage && data.images.length > 0) {
        firstUploadedImage = data.images[0];
      }
    }
    
    showNotification(`Successfully uploaded ${uploadedCount} images!`);
    
    // Refresh images list
    await fetchImages();
    
    // Select the first uploaded image
    if (firstUploadedImage) {
      const match = images.value.find(img => img.id === firstUploadedImage.id);
      if (match) selectImage(match);
    }
  } catch (error) {
    console.error('Upload error:', error);
    showNotification(error.message || 'Error uploading files', 'error');
    // Refresh whatever was successfully uploaded before the error
    await fetchImages();
  } finally {
    isUploading.value = false;
    // Reset file input values
    if (fileInput.value) fileInput.value.value = '';
    if (folderInput.value) folderInput.value.value = '';
  }
};

// Save Rename
const saveRename = async () => {
  if (!selectedImage.value) return;
  const newName = editFilename.value.trim();
  
  if (!newName) {
    showNotification('Filename cannot be empty', 'warning');
    editFilename.value = getFilenameWithoutExt(selectedImage.value.current_filename);
    return;
  }
  
  if (newName === getFilenameWithoutExt(selectedImage.value.current_filename)) return;
  
  try {
    const res = await fetch(`${API_URL}/api/images/${selectedImage.value.id}/rename`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_filename: newName })
    });
    
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to rename');
    }
    
    const data = await res.json();
    
    // Update local state
    const index = images.value.findIndex(img => img.id === selectedImage.value.id);
    if (index !== -1) {
      images.value[index] = data.image;
    }
    selectedImage.value = data.image;
    editFilename.value = getFilenameWithoutExt(data.image.current_filename);
    showNotification('Image renamed successfully');
  } catch (error) {
    console.error('Rename error:', error);
    showNotification(error.message || 'Failed to rename image', 'error');
  }
};

// Revert unsaved edits
const revertRename = () => {
  if (selectedImage.value) {
    editFilename.value = getFilenameWithoutExt(selectedImage.value.current_filename);
  }
};

// Excel Rename Handlers
const fetchExcelFiles = async () => {
  try {
    const res = await fetch(`${API_URL}/api/excel`);
    if (res.ok) {
      excelFilesList.value = await res.json();
    }
  } catch (err) {
    console.error('Error fetching excel list:', err);
  }
};

const selectExcelFile = async (id) => {
  if (!id) {
    clearExcel();
    return;
  }
  try {
    const res = await fetch(`${API_URL}/api/excel/${id}`);
    if (res.ok) {
      const file = await res.json();
      excelFileName.value = file.filename;
      excelHeaders.value = file.headers;
      excelData.value = file.data;
      excelFileUploaded.value = true;
      selectedExcelFileId.value = file.id;
      if (file.headers.length > 0) {
        selectedExcelColumn.value = file.headers[0];
      }
      excelSearchQuery.value = '';
      showNotification('Excel loaded successfully!');
    }
  } catch (err) {
    console.error('Error loading excel details:', err);
    showNotification('Failed to load Excel data', 'error');
  }
};

const startRenameExcel = () => {
  if (!selectedExcelFileId.value) return;
  editExcelName.value = excelFileName.value;
  isRenamingExcel.value = true;
};

const cancelRenameExcel = () => {
  isRenamingExcel.value = false;
  editExcelName.value = '';
};

const saveRenameExcel = async () => {
  if (!selectedExcelFileId.value || !editExcelName.value.trim()) return;
  try {
    const res = await fetch(`${API_URL}/api/excel/${selectedExcelFileId.value}/rename`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: editExcelName.value.trim() })
    });
    if (res.ok) {
      const json = await res.json();
      excelFileName.value = json.filename;
      isRenamingExcel.value = false;
      await fetchExcelFiles();
      showNotification('Excel renamed successfully');
    }
  } catch (err) {
    console.error('Error renaming excel:', err);
    showNotification('Failed to rename Excel', 'error');
  }
};

const deleteExcelFile = async (id) => {
  if (!id) return;
  if (!confirm('Are you sure you want to delete this Excel file from the database?')) return;
  try {
    const res = await fetch(`${API_URL}/api/excel/${id}`, {
      method: 'DELETE'
    });
    if (res.ok) {
      if (selectedExcelFileId.value === id) {
        clearExcel();
      }
      await fetchExcelFiles();
      showNotification('Excel deleted successfully');
    }
  } catch (err) {
    console.error('Error deleting excel:', err);
    showNotification('Failed to delete Excel', 'error');
  }
};

const handleExcelUpload = (event) => {
  const file = event.target.files[0];
  if (!file) return;
  
  event.target.value = '';
  excelFileName.value = file.name;
  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const data = new Uint8Array(e.target.result);
      const workbook = XLSX.read(data, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      
      const json = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
      if (json.length === 0) {
        showNotification('The uploaded Excel file is empty', 'warning');
        return;
      }
      
      const headers = json[0].map(h => String(h || '').trim()).filter(Boolean);
      const rows = [];
      for (let i = 1; i < json.length; i++) {
        const row = {};
        headers.forEach((header, index) => {
          row[header] = json[i][index];
        });
        rows.push(row);
      }

      // Save to database
      const response = await fetch(`${API_URL}/api/excel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          headers: headers,
          data: rows
        })
      });

      if (response.ok) {
        const savedFile = await response.json();
        await fetchExcelFiles();
        await selectExcelFile(savedFile.id);
        showNotification('Excel parsed and saved to database!');
      } else {
        // Fallback to local
        excelHeaders.value = headers;
        excelData.value = rows;
        excelFileUploaded.value = true;
        excelSearchQuery.value = '';
        selectedExcelFileId.value = null;
        if (headers.length > 0) {
          selectedExcelColumn.value = headers[0];
        }
        showNotification('Excel parsed locally (failed to save to DB)', 'warning');
      }
    } catch (err) {
      console.error('Error parsing Excel:', err);
      showNotification('Failed to parse Excel file', 'error');
    }
  };
  reader.readAsArrayBuffer(file);
};

const clearExcel = () => {
  excelData.value = [];
  excelHeaders.value = [];
  selectedExcelColumn.value = '';
  excelFileUploaded.value = false;
  excelFileName.value = '';
  excelSearchQuery.value = '';
  showExcelSuggestions.value = false;
  selectedExcelFileId.value = null;
  isRenamingExcel.value = false;
  if (excelFileInput.value) excelFileInput.value.value = '';
  showNotification('Excel link removed');
};

const selectExcelSuggestion = async (suggestionName) => {
  editFilename.value = suggestionName;
  excelSearchQuery.value = suggestionName;
  showExcelSuggestions.value = false;
  
  // Auto-save immediately
  await saveRename();
};

const handleExcelEnter = async () => {
  if (filteredExcelNamesList.value.length > 0) {
    await selectExcelSuggestion(filteredExcelNamesList.value[0]);
  }
};

const hideSuggestionsWithDelay = () => {
  setTimeout(() => {
    showExcelSuggestions.value = false;
  }, 250);
};

// Delete Image
const deleteImage = async (imageToDelete) => {
  if (!imageToDelete) return;
  
  const confirmDelete = confirm(`Are you sure you want to delete "${imageToDelete.current_filename}"? This action cannot be undone.`);
  if (!confirmDelete) return;
  
  try {
    const res = await fetch(`${API_URL}/api/images/${imageToDelete.id}`, {
      method: 'DELETE'
    });
    
    if (!res.ok) throw new Error('Failed to delete image');
    
    showNotification('Image deleted successfully');
    
    // If deleted image was selected, move selection to next/prev image
    const idx = images.value.findIndex(img => img.id === imageToDelete.id);
    images.value = images.value.filter(img => img.id !== imageToDelete.id);
    
    if (selectedImage.value && selectedImage.value.id === imageToDelete.id) {
      if (images.value.length > 0) {
        const nextIdx = Math.min(idx, images.value.length - 1);
        selectImage(images.value[nextIdx]);
      } else {
        selectImage(null);
      }
    }
  } catch (error) {
    console.error('Delete error:', error);
    showNotification('Error deleting image', 'error');
  }
};

// Delete All Images
const deleteAllImages = async () => {
  if (images.value.length === 0) return;
  
  const confirmDelete = confirm('Are you sure you want to delete ALL loaded images? This action will permanently remove all physical image files and database records, and cannot be undone.');
  if (!confirmDelete) return;
  
  try {
    const res = await fetch(`${API_URL}/api/images`, {
      method: 'DELETE'
    });
    
    if (!res.ok) throw new Error('Failed to delete all images');
    
    showNotification('All images deleted successfully');
    images.value = [];
    selectImage(null);
  } catch (error) {
    console.error('Delete all error:', error);
    showNotification('Error deleting all images', 'error');
  }
};

// List Navigation
const nextImage = () => {
  if (filteredImages.value.length <= 1) return;
  const currentIdx = filteredImages.value.findIndex(img => img.id === selectedImage.value.id);
  const nextIdx = (currentIdx + 1) % filteredImages.value.length;
  selectImage(filteredImages.value[nextIdx]);
};

const prevImage = () => {
  if (filteredImages.value.length <= 1) return;
  const currentIdx = filteredImages.value.findIndex(img => img.id === selectedImage.value.id);
  const prevIdx = (currentIdx - 1 + filteredImages.value.length) % filteredImages.value.length;
  selectImage(filteredImages.value[prevIdx]);
};

// Auto-save rotation and flip settings to the SQLite database
const autoSaveTransformations = async () => {
  if (!selectedImage.value) return;

  // Sync state locally
  selectedImage.value.rotation = rotation.value;
  selectedImage.value.flip_h = flipH.value ? 1 : 0;
  selectedImage.value.flip_v = flipV.value ? 1 : 0;

  const idx = images.value.findIndex(img => img.id === selectedImage.value.id);
  if (idx !== -1) {
    images.value[idx].rotation = rotation.value;
    images.value[idx].flip_h = flipH.value ? 1 : 0;
    images.value[idx].flip_v = flipV.value ? 1 : 0;
  }

  try {
    await fetch(`${API_URL}/api/images/${selectedImage.value.id}/transform`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        rotation: rotation.value,
        flip_h: flipH.value ? 1 : 0,
        flip_v: flipV.value ? 1 : 0
      })
    });
  } catch (error) {
    console.error('Failed to auto-save transformations:', error);
  }
};

// View controls
const zoomIn = () => { zoom.value = Math.min(zoom.value + 0.25, 4); };
const zoomOut = () => { zoom.value = Math.max(zoom.value - 0.25, 0.25); };
const resetView = () => {
  zoom.value = 1;
  panX.value = 0;
  panY.value = 0;

  // Only auto-save to database if there was actually a transformation to clear
  if (rotation.value !== 0 || flipH.value || flipV.value) {
    rotation.value = 0;
    flipH.value = false;
    flipV.value = false;
    autoSaveTransformations();
  } else {
    rotation.value = 0;
    flipH.value = false;
    flipV.value = false;
  }
};
const rotateRight = () => { 
  rotation.value = (rotation.value + 90) % 360; 
  autoSaveTransformations();
};
const rotateLeft = () => { 
  rotation.value = (rotation.value - 90 + 360) % 360; 
  autoSaveTransformations();
};
const toggleFlipH = () => { 
  flipH.value = !flipH.value; 
  autoSaveTransformations();
};
const toggleFlipV = () => { 
  flipV.value = !flipV.value; 
  autoSaveTransformations();
};

// Download selected image (with dynamic rotations/flips applied)
const downloadImage = () => {
  if (!selectedImage.value) return;
  const link = document.createElement('a');
  link.href = `${API_URL}/api/images/${selectedImage.value.id}/download`;
  link.download = selectedImage.value.current_filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

// Download all images inside a single ZIP file
const exportAllImages = () => {
  if (images.value.length === 0) return;
  
  showNotification('Preparing ZIP download...');
  
  const link = document.createElement('a');
  link.href = `${API_URL}/api/images/export`;
  link.download = 'images_export.zip';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

// Image load event to extract dimensions
const onImageLoad = (event) => {
  imgNaturalWidth.value = event.target.naturalWidth;
  imgNaturalHeight.value = event.target.naturalHeight;
};

// Image Panning Handlers
const startPan = (event) => {
  if (event.button !== 0) return; // Only left click
  isPanning.value = true;
  startPanX.value = event.clientX - panX.value;
  startPanY.value = event.clientY - panY.value;
  event.preventDefault();
};

const pan = (event) => {
  if (!isPanning.value) return;
  panX.value = event.clientX - startPanX.value;
  panY.value = event.clientY - startPanY.value;
};

const endPan = () => {
  isPanning.value = false;
};

// Mouse Wheel Zoom Handler
const handleWheel = (event) => {
  const zoomFactor = event.deltaY > 0 ? 1.15 : 0.85;
  const newZoom = zoom.value * zoomFactor;
  // Constrain between 15% and 800%
  zoom.value = Math.max(0.15, Math.min(newZoom, 8));
};

// Global key handlers
const handleKeyDown = (event) => {
  const isTyping = document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA';

  // Always allow Ctrl + > and Ctrl + < (or Ctrl + Arrows) to navigate, even when typing
  if (event.ctrlKey && (event.key === '>' || event.key === 'ArrowRight')) {
    event.preventDefault();
    nextImage();
    return;
  }
  if (event.ctrlKey && (event.key === '<' || event.key === 'ArrowLeft' || event.key === ',')) {
    event.preventDefault();
    prevImage();
    return;
  }

  // Focus search query with 'Ctrl+/', '/' or 'Ctrl+K'
  if ((event.ctrlKey && event.key === '/') || (event.key === '/' && !isTyping) || (event.ctrlKey && event.key === 'k' && !isTyping)) {
    event.preventDefault();
    if (searchInput.value) {
      searchInput.value.focus();
      searchInput.value.select();
    }
  }

  // Focus rename field with 'Ctrl+.' or '.'
  if ((event.ctrlKey && event.key === '.') || (event.key === '.' && !isTyping)) {
    event.preventDefault();
    if (renameMode.value === 'manual') {
      if (manualRenameInput.value) {
        manualRenameInput.value.focus();
        manualRenameInput.value.select();
      }
    } else {
      if (excelRenameInput.value) {
        excelRenameInput.value.focus();
        excelRenameInput.value.select();
      }
    }
  }
  
  // Close / escape search input focus
  if (event.key === 'Escape' && document.activeElement === searchInput.value) {
    searchInput.value.blur();
  }

  // Navigation (Arrow Keys) when not typing in text boxes
  if (!isTyping) {
    if (event.key === 'ArrowRight' || event.key === 'd') {
      nextImage();
    }
    if (event.key === 'ArrowLeft' || event.key === 'a') {
      prevImage();
    }
    if (event.key === 'r') {
      resetView();
    }
    if (event.key === 'Delete') {
      deleteImage(selectedImage.value);
    }
  }
};

// Initial load
onMounted(() => {
  fetchImages();
  fetchExcelFiles();
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('mouseup', endPan);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown);
  window.removeEventListener('mouseup', endPan);
});
</script>

<template>
  <div class="app-container">
    <!-- Notification Toast -->
    <Transition name="toast">
      <div v-if="notification" :class="['toast-notification', `toast-${notification.type}`]">
        <span class="toast-icon">
          <svg v-if="notification.type === 'success'" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
          <svg v-else-if="notification.type === 'error'" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
          <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>
        </span>
        <span class="toast-message">{{ notification.message }}</span>
      </div>
    </Transition>

    <!-- App Split Layout -->
    <div class="split-layout">
      
      <!-- LEFT SIDEBAR -->
      <aside class="sidebar">
        <!-- Brand Header -->
        <div class="sidebar-header">
          <div class="brand">
            <div class="brand-logo">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="w-6 h-6 text-violet-500">
                <path fill-rule="evenodd" d="M1.5 6a2.25 2.25 0 0 1 2.25-2.25h16.5A2.25 2.25 0 0 1 22.5 6v12a2.25 2.25 0 0 1-2.25 2.25H3.75A2.25 2.25 0 0 1 1.5 18V6ZM3 16.06V18c0 .414.336.75.75.75h16.5A.75.75 0 0 0 21 18v-1.94l-2.69-2.689a1.5 1.5 0 0 0-2.12 0l-.88.879.97.97a.75.75 0 1 1-1.06 1.06l-5.16-5.159a1.5 1.5 0 0 0-2.12 0L3 16.061Zm10.125-7.81a1.125 1.125 0 1 1 2.25 0 1.125 1.125 0 0 1-2.25 0Z" clip-rule="evenodd" />
              </svg>
            </div>
            <h1>AetherView</h1>
          </div>
          <span class="version-tag">v1.1</span>
        </div>

        <!-- Upload Zone / Buttons -->
        <div 
          class="upload-zone"
          :class="{ 'drag-over': isDragOver }"
          @dragover="handleDragOver"
          @dragleave="handleDragLeave"
          @drop="handleDrop"
        >
          <div class="upload-inner">
            <svg class="upload-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"></path>
            </svg>
            <p class="upload-main-text">Drag & drop files or folder here</p>
            <p class="upload-sub-text">Supports JPG, PNG, GIF, WEBP</p>
            
            <div class="upload-actions">
              <button class="btn btn-primary btn-sm" @click="triggerFileInput" :disabled="isUploading">
                <svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"></path></svg>
                Files
              </button>
              <button class="btn btn-secondary btn-sm" @click="triggerFolderInput" :disabled="isUploading">
                <svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"></path></svg>
                Folder
              </button>
              <button class="btn btn-success btn-sm" @click="exportAllImages" :disabled="images.length === 0" data-tooltip="Export all images in a ZIP file">
                <svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path></svg>
                Export
              </button>
            </div>
            
            <!-- Hidden inputs -->
            <input type="file" ref="fileInput" multiple accept="image/*" class="hidden" @change="handleFileSelect" />
            <input type="file" ref="folderInput" webkitdirectory directory multiple class="hidden" @change="handleFolderSelect" />
          </div>
          
          <!-- Upload overlay loader -->
          <div v-if="isUploading" class="upload-loading-overlay">
            <div class="loader"></div>
            <span>Uploading assets...</span>
          </div>
        </div>

        <!-- Search Bar -->
        <div class="search-container">
          <div class="search-input-wrapper">
            <svg class="search-icon-svg" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
            </svg>
            <input 
              ref="searchInput"
              v-model="searchQuery" 
              type="text" 
              placeholder="Fuzzy Search... (Press '/' to focus)" 
              class="search-input"
            />
            <button v-if="searchQuery" class="search-clear-btn" @click="searchQuery = ''">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
            </button>
          </div>
          
          <div class="search-meta">
            <div style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.5rem; width: 100%; justify-content: space-between;">
              <div style="display: flex; align-items: center; gap: 0.5rem;">
                <span style="font-size: 0.75rem; color: var(--text-muted);">Sort:</span>
                <select v-model="sortBy" class="excel-select" style="padding: 0.25rem; font-size: 0.75rem; height: auto;">
                  <option value="date_desc">Newest First</option>
                  <option value="date_asc">Oldest First</option>
                  <option value="name_asc">Name (A-Z)</option>
                  <option value="name_desc">Name (Z-A)</option>
                </select>
              </div>
              <button 
                v-if="images.length > 0" 
                class="clear-all-btn" 
                @click="deleteAllImages"
                title="Delete all uploaded images"
              >
                Delete All
              </button>
            </div>
            <span style="display: block; width: 100%; text-align: left;">Showing {{ filteredImages.length }} of {{ images.length }} items</span>
          </div>
        </div>

        <!-- Image List (Vertical Scroll) -->
        <div class="image-list-scroll">
          <div v-if="filteredImages.length === 0" class="empty-list-state">
            <svg class="w-12 h-12 text-gray-600 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
            </svg>
            <p>No matching images</p>
            <button v-if="searchQuery" class="btn btn-secondary btn-sm mt-2" @click="searchQuery = ''">Clear Search</button>
          </div>

          <div 
            v-for="img in filteredImages" 
            :key="img.id" 
            class="image-item-card"
            :class="{ 'active': selectedImage && selectedImage.id === img.id }"
            @click="selectImage(img)"
          >
            <!-- Thumbnail preview -->
            <div class="thumbnail-wrapper checkerboard">
              <img :src="API_URL + img.file_path" :alt="img.current_filename" loading="lazy" />
            </div>

            <!-- Metadata info -->
            <div class="item-details">
              <!-- Render name with fuzzy highlights -->
              <p class="item-name" v-html="getFuzzyHighlighted(img.current_filename, searchQuery)"></p>
              <div class="item-sub-meta">
                <span>{{ formatSize(img.file_size) }}</span>
                <span class="meta-dot">•</span>
                <span>{{ formatDate(img.uploaded_at).split(',')[0] }}</span>
              </div>
            </div>

            <!-- Inline delete button -->
            <button 
              class="item-delete-btn" 
              @click.stop="deleteImage(img)"
              data-tooltip="Delete Image"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
              </svg>
            </button>
          </div>
        </div>
      </aside>

      <!-- RIGHT MAIN AREA -->
      <main class="main-viewer" ref="mainViewer">
        
        <!-- SELECTED IMAGE STATE -->
        <div v-if="selectedImage" class="viewer-layout">
          
          <!-- Top Control Header (Rename Bar) -->
          <header class="viewer-header">
            <div class="rename-container">
              <!-- Mode Tabs -->
              <div class="rename-mode-tabs">
                <span class="rename-label">Rename Mode:</span>
                <button 
                  class="tab-btn" 
                  :class="{ 'active': renameMode === 'excel' }"
                  @click="renameMode = 'excel'"
                >
                  Excel Fuzzy Search
                </button>
                <button 
                  class="tab-btn" 
                  :class="{ 'active': renameMode === 'manual' }"
                  @click="renameMode = 'manual'"
                >
                  Manual Entry
                </button>
              </div>

              <!-- Content Based on Mode -->
              <div class="rename-input-group">
                <!-- 1. MANUAL MODE -->
                <input 
                  v-if="renameMode === 'manual'"
                  id="rename-input"
                  ref="manualRenameInput"
                  v-model="editFilename" 
                  type="text" 
                  class="rename-input"
                  placeholder="Enter new filename..."
                  @keydown.enter="saveRename"
                  @blur="saveRename"
                />

                <!-- 2. EXCEL MODE -->
                <div v-else class="excel-rename-wrapper">
                  <!-- Excel Selector and Controls -->
                  <div class="excel-selector-bar">
                    <!-- Dropdown Selection -->
                    <select 
                      :value="selectedExcelFileId" 
                      @change="selectExcelFile(Number($event.target.value) || null)"
                      class="excel-select"
                      title="Pick an uploaded Excel File"
                      style="flex-grow: 1; min-width: 140px;"
                    >
                      <option :value="null">-- Select Excel File --</option>
                      <option v-for="file in excelFilesList" :key="file.id" :value="file.id">
                        {{ file.filename }}
                      </option>
                    </select>

                    <!-- Upload New Excel Button -->
                    <label class="excel-upload-btn btn btn-secondary btn-icon-sm" data-tooltip="Upload New Excel">
                      <input 
                        type="file" 
                        ref="excelFileInput" 
                        accept=".xlsx,.xls,.csv" 
                        style="display: none;" 
                        @change="handleExcelUpload" 
                      />
                      <svg class="w-4 h-4 text-violet-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"></path></svg>
                    </label>

                    <!-- Rename / Delete Controls -->
                    <template v-if="selectedExcelFileId && !isRenamingExcel">
                      <button 
                        class="btn btn-secondary btn-icon-sm" 
                        @click="startRenameExcel"
                        data-tooltip="Rename Excel File"
                      >
                        <svg class="w-4 h-4 text-violet-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path></svg>
                      </button>
                      <button 
                        class="btn btn-secondary btn-icon-sm" 
                        @click="deleteExcelFile(selectedExcelFileId)"
                        data-tooltip="Delete Excel File"
                      >
                        <svg class="w-4 h-4 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                      </button>
                    </template>

                    <!-- Inline renaming input -->
                    <div v-if="isRenamingExcel" class="excel-rename-inline">
                      <input 
                        type="text" 
                        v-model="editExcelName" 
                        class="rename-input" 
                        style="padding: 0.35rem 0.5rem; max-width: 150px; height: 2rem;" 
                        placeholder="New Excel name..."
                        @keydown.enter="saveRenameExcel"
                        @keydown.esc="cancelRenameExcel"
                      />
                      <button class="btn btn-secondary btn-icon-sm" @click="saveRenameExcel">
                        <svg class="w-4 h-4 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>
                      </button>
                      <button class="btn btn-secondary btn-icon-sm" @click="cancelRenameExcel">
                        <svg class="w-4 h-4 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                      </button>
                    </div>
                  </div>

                  <!-- Column Select and Fuzzy Autocomplete -->
                  <div v-if="excelFileUploaded" class="excel-controls-compact" style="margin-top: 0.25rem;">
                    <!-- Column Select -->
                    <div class="excel-col-select-wrapper">
                      <select 
                        v-model="selectedExcelColumn" 
                        class="excel-select"
                        title="Select Excel Column for Names"
                      >
                        <option v-for="header in excelHeaders" :key="header" :value="header">
                          Col: {{ header }}
                        </option>
                      </select>
                    </div>

                    <!-- Autocomplete Input -->
                    <div class="excel-autocomplete-container">
                      <input 
                        type="text" 
                        ref="excelRenameInput"
                        v-model="excelSearchQuery"
                        @focus="showExcelSuggestions = true"
                        @blur="hideSuggestionsWithDelay"
                        @keydown.enter="handleExcelEnter"
                        placeholder="Search Excel Names..." 
                        class="rename-input excel-search-input"
                      />
                      
                      <!-- Suggestion Dropdown -->
                      <div 
                        v-if="showExcelSuggestions && filteredExcelNamesList.length > 0" 
                        class="excel-suggestions-dropdown"
                      >
                        <div 
                          v-for="suggestion in filteredExcelNamesList" 
                          :key="suggestion"
                          class="excel-suggestion-item"
                          @mousedown="selectExcelSuggestion(suggestion)"
                          v-html="getFuzzyHighlighted(suggestion, excelSearchQuery)"
                        ></div>
                      </div>

                      <div 
                        v-else-if="showExcelSuggestions && excelSearchQuery && filteredExcelNamesList.length === 0" 
                        class="excel-suggestions-dropdown empty-suggestions"
                      >
                        No matching Excel names
                      </div>
                    </div>

                    <!-- Clear Excel File -->
                    <button 
                      class="btn btn-secondary btn-icon-sm" 
                      @click="clearExcel" 
                      data-tooltip="Unlink Excel File"
                    >
                      <svg class="w-4 h-4 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                    </button>
                  </div>
                </div>

                <!-- Status indicators (shared) -->
                <Transition name="fade">
                  <div v-if="hasUnsavedChanges" class="unsaved-badge">
                    <span>Unsaved</span>
                  </div>
                </Transition>
                
                <button 
                  v-if="hasUnsavedChanges" 
                  class="btn btn-secondary btn-icon-sm"
                  @click="revertRename" 
                  data-tooltip="Revert Changes (Esc)"
                >
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 7.89M9 11l3-3 3 3m-3-3v12"></path></svg>
                </button>
                <button 
                  class="btn btn-primary"
                  :disabled="!hasUnsavedChanges"
                  @click="saveRename"
                >
                  <svg class="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>
                  Save
                </button>
              </div>
            </div>

            <!-- List Quick Navigation -->
            <div class="viewer-navigation">
              <button 
                class="btn btn-secondary btn-icon-sm" 
                @click="prevImage" 
                :disabled="filteredImages.length <= 1"
                data-tooltip="Previous (A / ←)"
              >
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"></path></svg>
              </button>
              <span class="nav-counter">{{ filteredImages.findIndex(img => img.id === selectedImage.id) + 1 }} / {{ filteredImages.length }}</span>
              <button 
                class="btn btn-secondary btn-icon-sm" 
                @click="nextImage" 
                :disabled="filteredImages.length <= 1"
                data-tooltip="Next (D / →)"
              >
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"></path></svg>
              </button>
            </div>
          </header>

          <!-- Interactive Action Menu Bar -->
          <div class="action-menubar">
            <!-- Manipulation Group -->
            <div class="menubar-group">
              <button class="btn-icon" @click="showImageEditor = true" data-tooltip="Edit Image (Crop & Temp)">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"></path></svg>
              </button>
              <div class="divider"></div>
              <button class="btn-icon" @click="zoomIn" data-tooltip="Zoom In (+)">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7"></path></svg>
              </button>
              <button class="btn-icon" @click="zoomOut" data-tooltip="Zoom Out (-)">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM4 10h12"></path></svg>
              </button>
              <button class="btn-icon" @click="resetView" data-tooltip="Reset View (R)">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 7.89M9 11l3-3 3 3m-3-3v12"></path></svg>
              </button>
              <div class="divider"></div>
              <button class="btn-icon" @click="rotateLeft" data-tooltip="Rotate Left">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12.066 11.2a1 1 0 000 1.6l5.334 4A1 1 0 0019 16V8a1 1 0 00-1.6-.8l-5.334 4z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 12a9 9 0 10-9 9"></path></svg>
              </button>
              <button class="btn-icon" @click="rotateRight" data-tooltip="Rotate Right">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11.934 12.8a1 1 0 000-1.6l-5.334-4A1 1 0 005 8v8a1 1 0 001.6.8l5.334-4z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 12a9 9 0 119 9"></path></svg>
              </button>
              <div class="divider"></div>
              <button class="btn-icon" :class="{ 'active-toggle': flipH }" @click="toggleFlipH" data-tooltip="Flip Horizontal">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"></path></svg>
              </button>
              <button class="btn-icon" :class="{ 'active-toggle': flipV }" @click="toggleFlipV" data-tooltip="Flip Vertical">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 8v12m0 0l-4-4m4 4l4-4m6 0V4m0 0l4 4m-4-4l-4 4"></path></svg>
              </button>
            </div>

            <!-- Utility Group -->
            <div class="menubar-group">
              <button class="btn btn-secondary" @click="downloadImage">
                <svg class="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path></svg>
                Download
              </button>
              <button class="btn btn-danger" @click="deleteImage(selectedImage)">
                <svg class="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                Delete
              </button>
            </div>
          </div>

          <!-- Main High-Quality Canvas (Centered Viewport) -->
          <div 
            class="canvas-viewport checkerboard"
            @mousedown="startPan"
            @mousemove="pan"
            @wheel.prevent="handleWheel"
            class-name="canvas-viewport"
            :style="{ cursor: isPanning ? 'grabbing' : 'grab' }"
          >
            <!-- Canvas Overlay for current transform context -->
            <div class="canvas-overlay">
              <span class="badge">Zoom: {{ Math.round(zoom * 100) }}%</span>
              <span class="badge">Rotation: {{ rotation }}°</span>
              <span v-if="flipH" class="badge">Flipped H</span>
              <span v-if="flipV" class="badge">Flipped V</span>
            </div>

            <!-- Transformation Target Image Wrapper -->
            <div 
              class="canvas-img-container"
              :style="{
                transform: `translate(${panX}px, ${panY}px) scale(${zoom}) rotate(${rotation}deg) scaleX(${flipH ? -1 : 1}) scaleY(${flipV ? -1 : 1})`
              }"
            >
              <img 
                :src="API_URL + selectedImage.file_path" 
                :alt="selectedImage.current_filename" 
                class="main-canvas-img"
                draggable="false"
                @load="onImageLoad"
              />
            </div>
          </div>

          <!-- Bottom Structured Metadata Grid -->
          <footer class="metadata-footer">
            <h2>Image Details & Properties</h2>
            <div class="metadata-grid">
              
              <div class="meta-card">
                <span class="meta-label">Original Name</span>
                <span class="meta-value text-truncate" :title="selectedImage.original_filename">{{ selectedImage.original_filename }}</span>
              </div>
              
              <div class="meta-card">
                <span class="meta-label">File Resolution</span>
                <span class="meta-value">{{ imgNaturalWidth }} × {{ imgNaturalHeight }} pixels</span>
              </div>
              
              <div class="meta-card">
                <span class="meta-label">File Size</span>
                <span class="meta-value">{{ formatSize(selectedImage.file_size) }}</span>
              </div>
              
              <div class="meta-card">
                <span class="meta-label">Upload Timestamp</span>
                <span class="meta-value">{{ formatDate(selectedImage.uploaded_at) }}</span>
              </div>

              <div class="meta-card">
                <span class="meta-label">Database Index</span>
                <span class="meta-value">Record #{{ selectedImage.id }}</span>
              </div>
              
              <div class="meta-card">
                <span class="meta-label">Relative Path</span>
                <span class="meta-value text-truncate" :title="selectedImage.file_path">{{ selectedImage.file_path }}</span>
              </div>

            </div>
          </footer>

        </div>

        <!-- NO SELECTED IMAGE STATE (PLACEHOLDER) -->
        <div v-else class="empty-viewer-state">
          <div class="empty-icon-wrapper">
            <svg class="w-20 h-20 text-gray-700 animate-pulse-glow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path>
            </svg>
          </div>
          <h2>Select an image to view details</h2>
          <p>Choose an item from the left sidebar panel to inspect properties, perform rotations, zooms, and inline filename updates.</p>
          <div class="viewer-quick-tips">
            <div class="tip-item">
              <kbd class="kbd">/</kbd>
              <span>Focus search query bar</span>
            </div>
            <div class="tip-item">
              <kbd class="kbd">←</kbd> / <kbd class="kbd">→</kbd> or <kbd class="kbd">A</kbd> / <kbd class="kbd">D</kbd>
              <span>Previous / Next image in list</span>
            </div>
            <div class="tip-item">
              <kbd class="kbd">R</kbd>
              <span>Reset zoom and rotations</span>
            </div>
          </div>
        </div>

      </main>

    </div>

    <!-- Image Editor Modal -->
    <ImageEditorModal 
      :show="showImageEditor" 
      :src="selectedImage ? API_URL + selectedImage.file_path.split('?')[0] : ''" 
      @close="showImageEditor = false" 
      @save="saveEditedImage" 
    />
  </div>
</template>

<style scoped>
.app-container {
  display: flex;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background-color: var(--bg-primary);
}

.split-layout {
  display: flex;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

/* SIDEBAR STYLES */
.sidebar {
  width: 380px;
  min-width: 320px;
  max-width: 450px;
  background-color: var(--bg-secondary);
  border-right: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  height: 100%;
  flex-shrink: 0;
  z-index: 10;
}

.sidebar-header {
  padding: 1.25rem 1.5rem;
  border-bottom: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.brand {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.brand-logo {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 0.5rem;
  background-color: rgba(139, 92, 246, 0.15);
  color: var(--accent);
  border: 1px solid rgba(139, 92, 246, 0.3);
}

.brand h1 {
  font-size: 1.25rem;
  font-weight: 700;
  margin: 0;
  color: white;
  letter-spacing: -0.025em;
}

.version-tag {
  font-size: 0.75rem;
  background-color: var(--border-color);
  color: var(--text-secondary);
  padding: 0.125rem 0.375rem;
  border-radius: 0.25rem;
  font-weight: 600;
}

/* Upload Dropzone */
.upload-zone {
  margin: 1rem 1.25rem 0 1.25rem;
  padding: 1.25rem 1rem;
  border: 2px dashed var(--border-color);
  border-radius: 0.75rem;
  background-color: rgba(19, 20, 31, 0.4);
  text-align: center;
  position: relative;
  transition: all 0.25s ease;
  overflow: hidden;
  flex-shrink: 0;
}

.upload-zone.drag-over {
  border-color: var(--accent);
  background-color: rgba(139, 92, 246, 0.08);
  box-shadow: 0 0 15px rgba(139, 92, 246, 0.15);
}

.upload-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  pointer-events: none; /* Allows drop to fall through to container */
}

.upload-inner * {
  pointer-events: auto; /* Re-enable for buttons inside */
}

.upload-icon {
  width: 2.5rem;
  height: 2.5rem;
  color: var(--text-muted);
  margin-bottom: 0.5rem;
  transition: color 0.2s;
}

.upload-zone:hover .upload-icon {
  color: var(--accent);
}

.upload-main-text {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--text-primary);
  margin: 0 0 0.125rem 0;
}

.upload-sub-text {
  font-size: 0.75rem;
  color: var(--text-muted);
  margin: 0 0 1rem 0;
}

.upload-actions {
  display: flex;
  gap: 0.5rem;
  justify-content: center;
}

.btn-sm {
  padding: 0.375rem 0.75rem;
  font-size: 0.75rem;
  border-radius: 0.375rem;
}

.hidden {
  display: none !important;
}

.upload-loading-overlay {
  position: absolute;
  inset: 0;
  background-color: rgba(19, 20, 31, 0.95);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  z-index: 20;
}

.loader {
  border: 3px solid var(--border-color);
  border-top: 3px solid var(--accent);
  border-radius: 50%;
  width: 1.75rem;
  height: 1.75rem;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

/* Search Bar Styles */
.search-container {
  padding: 1rem 1.25rem 0.5rem 1.25rem;
  flex-shrink: 0;
}

.search-input-wrapper {
  position: relative;
  width: 100%;
}

.search-icon-svg {
  position: absolute;
  left: 0.75rem;
  top: 50%;
  transform: translateY(-50%);
  width: 1rem;
  height: 1rem;
  color: var(--text-muted);
  pointer-events: none;
}

.search-input {
  width: 100%;
  padding: 0.625rem 2.25rem 0.625rem 2.25rem;
  background-color: var(--bg-tertiary);
  border: 1px solid var(--border-color);
  color: white;
  border-radius: 0.5rem;
  font-size: 0.875rem;
  transition: all 0.2s;
  box-sizing: border-box;
}

.search-input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(139, 92, 246, 0.15);
  background-color: var(--bg-elevated);
}

.search-clear-btn {
  position: absolute;
  right: 0.75rem;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 0.125rem;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
}
.search-clear-btn:hover {
  color: white;
  background-color: var(--border-color);
}

.search-meta {
  margin-top: 0.5rem;
  display: flex;
  justify-content: space-between;
  font-size: 0.75rem;
  color: var(--text-muted);
  padding: 0 0.25rem;
}

.clear-all-btn {
  background: none;
  border: none;
  color: var(--danger-hover);
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  padding: 0;
  transition: color 0.2s;
  display: inline-flex;
  align-items: center;
}

.clear-all-btn:hover {
  color: var(--danger);
  text-decoration: underline;
}

/* Image Item List Scroll */
.image-list-scroll {
  flex-grow: 1;
  overflow-y: auto;
  padding: 0.5rem 1.25rem 1.5rem 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
}

.empty-list-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 3rem 1rem;
  color: var(--text-muted);
  font-size: 0.875rem;
  text-align: center;
}

.image-item-card {
  display: flex;
  align-items: center;
  padding: 0.625rem;
  background-color: var(--bg-tertiary);
  border: 1px solid var(--border-color);
  border-radius: 0.625rem;
  cursor: pointer;
  transition: all 0.2s ease;
  position: relative;
  overflow: hidden;
  flex-shrink: 0;
}

.image-item-card:hover {
  background-color: var(--bg-elevated);
  border-color: var(--border-focus);
}

.image-item-card.active {
  background-color: rgba(139, 92, 246, 0.08);
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}

.thumbnail-wrapper {
  width: 3.25rem;
  height: 3.25rem;
  border-radius: 0.375rem;
  overflow: hidden;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border-color);
}

.thumbnail-wrapper img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.item-details {
  margin-left: 0.75rem;
  flex-grow: 1;
  min-width: 0; /* Ensures text truncate works in flexbox */
}

.item-name {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--text-primary);
  margin: 0 0 0.125rem 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.item-sub-meta {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  font-size: 0.75rem;
  color: var(--text-muted);
}

.meta-dot {
  font-size: 0.5rem;
  opacity: 0.5;
}

.item-delete-btn {
  opacity: 0;
  position: absolute;
  right: 0.75rem;
  top: 50%;
  transform: translateY(-50%);
  background-color: rgba(239, 68, 68, 0.15);
  border: 1px solid rgba(239, 68, 68, 0.3);
  color: var(--danger-hover);
  padding: 0.375rem;
  border-radius: 0.375rem;
  cursor: pointer;
  transition: all 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
}

.image-item-card:hover .item-delete-btn {
  opacity: 1;
}

.item-delete-btn:hover {
  background-color: var(--danger);
  color: white;
  border-color: var(--danger);
}

/* RIGHT VIEWER STYLES */
.main-viewer {
  flex-grow: 1;
  height: 100%;
  background-color: var(--bg-primary);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.viewer-layout {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  overflow: hidden;
}

/* Header & Rename input */
.viewer-header {
  padding: 1rem 2rem;
  background-color: var(--bg-secondary);
  border-bottom: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}

.rename-container {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  flex-grow: 1;
  max-width: 550px;
  margin-right: 1.5rem;
}

.rename-label {
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-muted);
}

.rename-input-group {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  position: relative;
}

.rename-input {
  flex-grow: 1;
  background-color: var(--bg-tertiary);
  border: 1px solid var(--border-color);
  color: white;
  padding: 0.5rem 0.75rem;
  border-radius: 0.375rem;
  font-size: 0.875rem;
  font-weight: 600;
  transition: all 0.2s;
}

.rename-input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(139, 92, 246, 0.15);
  background-color: var(--bg-elevated);
}

.unsaved-badge {
  font-size: 0.75rem;
  color: var(--warning);
  background-color: rgba(245, 158, 11, 0.1);
  border: 1px solid rgba(245, 158, 11, 0.2);
  padding: 0.25rem 0.5rem;
  border-radius: 0.25rem;
  font-weight: 600;
  animation: pulse 1.5s infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 0.8; }
  50% { opacity: 0.4; }
}

.btn-icon-sm {
  width: 2rem;
  height: 2rem;
  padding: 0;
}

/* Nav control counters */
.viewer-navigation {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-shrink: 0;
}

.nav-counter {
  font-size: 0.875rem;
  color: var(--text-secondary);
  font-weight: 600;
}

/* Action Menubar */
.action-menubar {
  padding: 0.625rem 2rem;
  background-color: var(--bg-tertiary);
  border-bottom: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}

.menubar-group {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.divider {
  width: 1px;
  height: 1.5rem;
  background-color: var(--border-color);
  margin: 0 0.5rem;
}

.active-toggle {
  background-color: var(--accent);
  color: white;
  border-color: var(--accent);
}
.active-toggle:hover {
  background-color: var(--accent-hover);
  color: white;
}

/* Interactive Canvas Viewport */
.canvas-viewport {
  flex-grow: 1;
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: inset 0 0 20px rgba(0, 0, 0, 0.5);
  user-select: none;
}

.canvas-overlay {
  position: absolute;
  top: 1rem;
  left: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  z-index: 5;
  pointer-events: none;
}

.badge {
  font-size: 0.75rem;
  background-color: rgba(19, 20, 31, 0.85);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  padding: 0.25rem 0.5rem;
  border-radius: 0.25rem;
  backdrop-filter: blur(4px);
  width: max-content;
}

.canvas-img-container {
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.1s ease-out; /* Slight transition for smooth scroll zoom */
  transform-origin: center center;
}

.main-canvas-img {
  max-width: 85vw;
  max-height: 55vh;
  box-shadow: var(--shadow-lg), 0 0 0 1px var(--border-color);
  pointer-events: none;
  background-color: transparent;
  border-radius: 0.25rem;
}

/* Metadata Footer */
.metadata-footer {
  padding: 1.25rem 2rem;
  background-color: var(--bg-secondary);
  border-top: 1px solid var(--border-color);
  flex-shrink: 0;
}

.metadata-footer h2 {
  font-size: 0.875rem;
  font-weight: 700;
  text-transform: uppercase;
  color: var(--text-muted);
  margin: 0 0 0.75rem 0;
  letter-spacing: 0.05em;
}

.metadata-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(120px, 1fr));
  gap: 1rem;
}

@media (max-width: 1200px) {
  .metadata-grid {
    grid-template-columns: repeat(3, 1fr);
  }
}

.meta-card {
  background-color: var(--bg-tertiary);
  border: 1px solid var(--border-color);
  padding: 0.625rem 0.75rem;
  border-radius: 0.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  min-width: 0;
}

.meta-label {
  font-size: 0.75rem;
  color: var(--text-muted);
}

.meta-value {
  font-size: 0.875rem;
  font-weight: 600;
  color: white;
}

.text-truncate {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* EMPTY VIEWER STATE (PLACEHOLDER) */
.empty-viewer-state {
  flex-grow: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 2rem;
  text-align: center;
  max-width: 600px;
  margin: 0 auto;
}

.empty-icon-wrapper {
  width: 6rem;
  height: 6rem;
  border-radius: 50%;
  background-color: rgba(139, 92, 246, 0.04);
  color: var(--accent);
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px dashed rgba(139, 92, 246, 0.15);
  margin-bottom: 1.5rem;
}

.empty-viewer-state h2 {
  font-size: 1.5rem;
  font-weight: 700;
  color: white;
  margin: 0 0 0.5rem 0;
}

.empty-viewer-state p {
  font-size: 0.95rem;
  color: var(--text-secondary);
  line-height: 1.6;
  margin-bottom: 2rem;
}

.viewer-quick-tips {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  align-items: flex-start;
  background-color: var(--bg-secondary);
  border: 1px solid var(--border-color);
  padding: 1.25rem 1.5rem;
  border-radius: 0.75rem;
  width: 100%;
}

.tip-item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  font-size: 0.875rem;
  color: var(--text-secondary);
}

.kbd {
  background-color: var(--bg-tertiary);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  border-radius: 0.25rem;
  padding: 0.125rem 0.375rem;
  font-family: inherit;
  font-size: 0.75rem;
  font-weight: 700;
  box-shadow: 0 1px 1px rgba(0,0,0,0.2);
}

/* Toast Notifications */
.toast-notification {
  position: fixed;
  top: 1.5rem;
  right: 1.5rem;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.875rem 1.25rem;
  border-radius: 0.5rem;
  z-index: 9999;
  box-shadow: var(--shadow-lg), 0 0 15px rgba(0, 0, 0, 0.25);
  animation: slideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  max-width: 400px;
}

.toast-success {
  background-color: #064e3b;
  border: 1px solid #059669;
  color: #a7f3d0;
}

.toast-error {
  background-color: #7f1d1d;
  border: 1px solid #dc2626;
  color: #fca5a5;
}

.toast-warning {
  background-color: #78350f;
  border: 1px solid #d97706;
  color: #fde68a;
}

.toast-message {
  font-weight: 500;
  font-size: 0.875rem;
}

@keyframes slideIn {
  from { transform: translateX(120%); }
  to { transform: translateX(0); }
}

/* Vue Transitions */
.toast-enter-active,
.toast-leave-active {
  transition: all 0.3s ease;
}
.toast-enter-from,
.toast-leave-to {
  transform: translateX(120%);
  opacity: 0;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* Rename Mode Tabs */
.rename-mode-tabs {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.375rem;
}

.tab-btn {
  background: transparent;
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  font-size: 0.75rem;
  font-weight: 600;
  padding: 0.25rem 0.5rem;
  border-radius: 0.25rem;
  cursor: pointer;
  transition: all 0.2s;
}

.tab-btn:hover {
  border-color: var(--accent);
  color: white;
}

.tab-btn.active {
  background-color: var(--accent);
  color: white;
  border-color: var(--accent);
}

/* Excel Rename Layouts */
.excel-rename-wrapper {
  display: flex;
  flex-grow: 1;
  align-items: center;
}

.excel-upload-compact {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  width: auto;
}

.excel-upload-btn {
  display: inline-flex;
  align-items: center;
  background-color: rgba(139, 92, 246, 0.08);
  border: 1px dashed rgba(139, 92, 246, 0.35);
  color: var(--accent-hover);
  padding: 0.45rem 1rem;
  border-radius: 0.375rem;
  cursor: pointer;
  font-size: 0.85rem;
  font-weight: 600;
  transition: all 0.2s;
  width: auto;
  max-width: fit-content;
}

.excel-upload-btn-icon {
  width: 1rem;
  height: 1rem;
  margin-right: 0.375rem;
  flex-shrink: 0;
}

.excel-upload-btn:hover {
  background-color: rgba(139, 92, 246, 0.18);
  border-color: var(--accent);
}

.excel-controls-compact {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
}

.excel-col-select-wrapper {
  flex-shrink: 0;
}

.excel-select {
  background-color: var(--bg-tertiary);
  border: 1px solid var(--border-color);
  color: white;
  padding: 0.5rem;
  border-radius: 0.375rem;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  outline: none;
}

.excel-select:focus {
  border-color: var(--accent);
}

.excel-autocomplete-container {
  position: relative;
  flex-grow: 1;
}

.excel-suggestions-dropdown {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  background-color: var(--bg-tertiary);
  border: 1px solid var(--border-color);
  border-radius: 0.375rem;
  max-height: 200px;
  overflow-y: auto;
  z-index: 999;
  margin-top: 0.25rem;
  box-shadow: var(--shadow-lg);
}

.excel-suggestion-item {
  padding: 0.5rem 0.75rem;
  cursor: pointer;
  font-size: 0.875rem;
  text-align: left;
  border-bottom: 1px solid rgba(255, 255, 255, 0.02);
}

.excel-suggestion-item:hover {
  background-color: var(--bg-elevated);
  color: var(--accent-hover);
}

.empty-suggestions {
  padding: 0.75rem;
  font-size: 0.75rem;
  color: var(--text-muted);
  text-align: center;
}

.excel-selector-bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
}

.excel-rename-inline {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}
</style>
