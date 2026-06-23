<script setup>
import { ref, watch } from 'vue'

const props = defineProps({
  src: String,
  show: Boolean
})

const emit = defineEmits(['close', 'save'])

const canvasRef = ref(null)
const imageObj = ref(null)

const cropRect = ref({ x: 0, y: 0, w: 0, h: 0 })
const isCropping = ref(true)
const isDragging = ref(false)
const dragStart = ref({ x: 0, y: 0 })

function loadImage() {
  if (!props.src) return
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => {
    imageObj.value = img
    cropRect.value = { x: 0, y: 0, w: img.width, h: img.height }
    drawCanvas()
  }
  img.src = props.src
}

watch(() => props.show, (newVal) => {
  if (newVal) {
    isCropping.value = true
    loadImage()
  }
})

function drawCanvas() {
  const canvas = canvasRef.value
  const img = imageObj.value
  if (!canvas || !img) return
  
  const ctx = canvas.getContext('2d')
  canvas.width = img.width
  canvas.height = img.height
  
  ctx.drawImage(img, 0, 0)

  // Dim outside crop rect
  if (isCropping.value) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)'
    ctx.fillRect(0, 0, canvas.width, cropRect.value.y)
    ctx.fillRect(0, cropRect.value.y + cropRect.value.h, canvas.width, canvas.height - (cropRect.value.y + cropRect.value.h))
    ctx.fillRect(0, cropRect.value.y, cropRect.value.x, cropRect.value.h)
    ctx.fillRect(cropRect.value.x + cropRect.value.w, cropRect.value.y, canvas.width - (cropRect.value.x + cropRect.value.w), cropRect.value.h)
    
    // Draw crop border
    ctx.strokeStyle = '#0ea5e9'
    ctx.lineWidth = 2
    ctx.strokeRect(cropRect.value.x, cropRect.value.y, cropRect.value.w, cropRect.value.h)
  }
}

function getMousePos(evt) {
  const canvas = canvasRef.value
  const rect = canvas.getBoundingClientRect()
  const scaleX = canvas.width / rect.width
  const scaleY = canvas.height / rect.height
  return {
    x: (evt.clientX - rect.left) * scaleX,
    y: (evt.clientY - rect.top) * scaleY
  }
}

function handleMouseDown(e) {
  if (!isCropping.value) return
  isDragging.value = true
  const pos = getMousePos(e)
  dragStart.value = pos
  cropRect.value = { x: pos.x, y: pos.y, w: 0, h: 0 }
  drawCanvas()
}

function handleMouseMove(e) {
  if (!isDragging.value || !isCropping.value) return
  const pos = getMousePos(e)
  
  cropRect.value = {
    x: Math.min(dragStart.value.x, pos.x),
    y: Math.min(dragStart.value.y, pos.y),
    w: Math.abs(pos.x - dragStart.value.x),
    h: Math.abs(pos.y - dragStart.value.y)
  }
  drawCanvas()
}

function handleMouseUp() {
  if (!isCropping.value) return
  isDragging.value = false
  if (cropRect.value.w === 0 || cropRect.value.h === 0) {
    if (imageObj.value) {
      cropRect.value = { x: 0, y: 0, w: imageObj.value.width, h: imageObj.value.height }
      drawCanvas()
    }
  }
}

function toggleCrop() {
  isCropping.value = !isCropping.value
  if (!isCropping.value && imageObj.value) {
    cropRect.value = { x: 0, y: 0, w: imageObj.value.width, h: imageObj.value.height }
  }
  drawCanvas()
}

function applyCrop() {
  if (cropRect.value.w === 0 || cropRect.value.h === 0) return
  
  const canvas = canvasRef.value
  const ctx = canvas.getContext('2d')
  
  isCropping.value = false
  drawCanvas()
  
  const croppedData = ctx.getImageData(cropRect.value.x, cropRect.value.y, cropRect.value.w, cropRect.value.h)
  
  canvas.width = cropRect.value.w
  canvas.height = cropRect.value.h
  ctx.putImageData(croppedData, 0, 0)
  
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => {
    imageObj.value = img
    cropRect.value = { x: 0, y: 0, w: img.width, h: img.height }
    isCropping.value = true
    drawCanvas()
  }
  img.src = canvas.toDataURL('image/png')
}

function saveEdit() {
  const oldCrop = isCropping.value
  isCropping.value = false
  drawCanvas()
  
  const dataUrl = canvasRef.value.toDataURL('image/png')
  emit('save', dataUrl)
  
  isCropping.value = oldCrop
}

function resetImage() {
  isCropping.value = true
  loadImage()
}
</script>

<template>
  <div v-if="show" class="modal-backdrop fade-in">
    <div class="modal-panel">
      
      <!-- Header -->
      <div class="modal-header">
        <h3 class="modal-title">
          <svg class="w-5 h-5 text-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          Edit Image
        </h3>
        <button @click="emit('close')" class="modal-close-btn">
          <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <!-- Body -->
      <div class="modal-body">
        <!-- Canvas Container -->
        <div class="canvas-container checkerboard">
          <canvas 
            ref="canvasRef" 
            class="edit-canvas"
            @mousedown="handleMouseDown"
            @mousemove="handleMouseMove"
            @mouseup="handleMouseUp"
            @mouseleave="handleMouseUp"
          ></canvas>
        </div>

        <!-- Controls Sidebar -->
        <div class="controls-sidebar">
          
          <!-- Crop Tools -->
          <div class="control-group">
            <h4 class="control-label">Crop Image</h4>
            <div class="flex-row gap-2">
              <button 
                @click="toggleCrop"
                class="btn flex-1 flex-center gap-1 border-btn"
                :class="{ 'btn-active': isCropping }"
              >
                <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M14.121 14.121L19 19m-7-7l7-7m-7 7l-2.879 2.879M12 12L9.121 9.121m0 5.758a3 3 0 10-4.243-4.243 3 3 0 004.243 4.243z" />
                </svg>
                {{ isCropping ? 'Cancel Crop' : 'Start Crop' }}
              </button>

              <button 
                v-if="isCropping"
                @click="applyCrop"
                class="btn flex-1 flex-center gap-1 btn-primary"
              >
                <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                </svg>
                Apply Crop
              </button>
            </div>
            <p v-if="isCropping" class="help-text">
              Click and drag on the image to select a region, then click "Apply Crop".
            </p>
          </div>

          <div class="control-group mt-auto border-top pt-3">
            <button 
              @click="resetImage"
              class="btn btn-secondary w-full mb-2"
            >
              Reset All Edits
            </button>
            <button 
              @click="saveEdit"
              class="btn btn-primary w-full shadow-glow"
            >
              Save Changes
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: rgba(11, 12, 16, 0.85);
  backdrop-filter: blur(4px);
  padding: 1rem;
}

.modal-panel {
  width: 100%;
  max-width: 1000px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  background-color: var(--bg-secondary);
  border: 1px solid var(--border-color);
  border-radius: 0.75rem;
  box-shadow: var(--shadow-lg);
  overflow: hidden;
}

.modal-header {
  padding: 1rem 1.5rem;
  border-bottom: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  background-color: var(--bg-tertiary);
}

.modal-title {
  font-size: 1.125rem;
  font-weight: 600;
  color: white;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
}

.text-accent {
  color: var(--accent);
}

.modal-close-btn {
  background: none;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 0.25rem;
  border-radius: 0.25rem;
  transition: color 0.2s;
}

.modal-close-btn:hover {
  color: var(--text-primary);
}

.modal-body {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

@media (min-width: 768px) {
  .modal-body {
    flex-direction: row;
  }
}

.canvas-container {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
  overflow: hidden;
  background-color: var(--bg-primary);
}

.edit-canvas {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  cursor: crosshair;
  border-radius: 0.25rem;
  box-shadow: var(--shadow-md);
}

.controls-sidebar {
  width: 100%;
  background-color: var(--bg-elevated);
  border-top: 1px solid var(--border-color);
  padding: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  overflow-y: auto;
  flex-shrink: 0;
}

@media (min-width: 768px) {
  .controls-sidebar {
    width: 320px;
    border-top: none;
    border-left: 1px solid var(--border-color);
  }
}

.control-group {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.control-label {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--text-primary);
  margin: 0 0 0.25rem 0;
}

.font-mono {
  font-family: monospace;
}

.flex-row {
  display: flex;
  flex-direction: row;
}

.flex-1 {
  flex: 1;
}

.flex-center {
  display: flex;
  align-items: center;
  justify-content: center;
}

.gap-1 { gap: 0.25rem; }
.gap-2 { gap: 0.5rem; }
.pt-3 { padding-top: 1rem; }
.mt-auto { margin-top: auto; }
.mb-2 { margin-bottom: 0.5rem; }
.w-full { width: 100%; }

.border-top {
  border-top: 1px solid var(--border-color);
}

.border-btn {
  background-color: var(--bg-tertiary);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
}

.border-btn:hover {
  background-color: var(--bg-secondary);
  color: var(--text-primary);
}

.btn-active {
  background-color: rgba(139, 92, 246, 0.1);
  border-color: var(--accent);
  color: var(--accent);
}

.help-text {
  font-size: 0.625rem;
  color: var(--text-muted);
  margin: 0.25rem 0 0 0;
}

.shadow-glow {
  box-shadow: var(--shadow-glow);
}
</style>
