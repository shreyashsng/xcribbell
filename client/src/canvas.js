export class CanvasManager {
  constructor(canvasElement, onDrawAction) {
    this.canvas = canvasElement;
    this.ctx = this.canvas.getContext('2d');
    this.onDrawAction = onDrawAction; // callback to emit over socket
    
    this.isDrawing = false;
    this.currentTool = 0; // Pencil
    this.currentColor = '#000000';
    this.brushSize = 4;
    this.enabled = false; // disabled by default
    
    // Binding Mouse Events
    this.onMouseDown = this.onMouseDown.bind(this);
    this.onMouseMove = this.onMouseMove.bind(this);
    this.onMouseUp = this.onMouseUp.bind(this);
    
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    this.canvas.addEventListener('mousemove', this.onMouseMove);
    this.canvas.addEventListener('mouseup', this.onMouseUp);
    this.canvas.addEventListener('mouseleave', this.onMouseUp);

    // Binding Touch Events (Mobile Support)
    this.onTouchStart = this.onTouchStart.bind(this);
    this.onTouchMove = this.onTouchMove.bind(this);
    this.onTouchEnd = this.onTouchEnd.bind(this);

    this.canvas.addEventListener('touchstart', this.onTouchStart, { passive: false });
    this.canvas.addEventListener('touchmove', this.onTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this.onTouchEnd);
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (enabled) {
      this.canvas.classList.add('drawing-enabled');
    } else {
      this.canvas.classList.remove('drawing-enabled');
    }
  }

  // Draw stroke locally and emit (Mouse)
  onMouseDown(e) {
    if (!this.enabled) return;
    const rect = this.canvas.getBoundingClientRect();
    this.isDrawing = true;
    this.lastX = e.clientX - rect.left;
    this.lastY = e.clientY - rect.top;
  }

  onMouseMove(e) {
    if (!this.enabled || !this.isDrawing) return;
    const rect = this.canvas.getBoundingClientRect();
    const currentX = e.clientX - rect.left;
    const currentY = e.clientY - rect.top;
    
    // Convert relative positions to 0-1000 range based on displayed bounding rect dimensions
    const startX = Math.round((this.lastX / rect.width) * 1000);
    const startY = Math.round((this.lastY / rect.height) * 1000);
    const endX = Math.round((currentX / rect.width) * 1000);
    const endY = Math.round((currentY / rect.height) * 1000);

    const strokeData = [this.currentTool, this.currentColor, this.brushSize, startX, startY, endX, endY];
    
    this.drawStroke(strokeData);
    
    if (this.onDrawAction) {
      this.onDrawAction([strokeData]);
    }
    
    this.lastX = currentX;
    this.lastY = currentY;
  }

  onMouseUp() {
    this.isDrawing = false;
  }

  // Touch handlers for drawing on mobile
  onTouchStart(e) {
    if (!this.enabled) return;
    e.preventDefault(); // Stop mobile scrolling while drawing
    const touch = e.touches[0];
    const rect = this.canvas.getBoundingClientRect();
    this.isDrawing = true;
    this.lastX = touch.clientX - rect.left;
    this.lastY = touch.clientY - rect.top;
  }

  onTouchMove(e) {
    if (!this.enabled || !this.isDrawing) return;
    e.preventDefault(); // Stop mobile scrolling while drawing
    const touch = e.touches[0];
    const rect = this.canvas.getBoundingClientRect();
    const currentX = touch.clientX - rect.left;
    const currentY = touch.clientY - rect.top;

    const startX = Math.round((this.lastX / rect.width) * 1000);
    const startY = Math.round((this.lastY / rect.height) * 1000);
    const endX = Math.round((currentX / rect.width) * 1000);
    const endY = Math.round((currentY / rect.height) * 1000);

    const strokeData = [this.currentTool, this.currentColor, this.brushSize, startX, startY, endX, endY];
    
    this.drawStroke(strokeData);
    
    if (this.onDrawAction) {
      this.onDrawAction([strokeData]);
    }

    this.lastX = currentX;
    this.lastY = currentY;
  }

  onTouchEnd() {
    this.isDrawing = false;
  }

  // Execute a stroke (received from server or local)
  drawStroke(data) {
    const [tool, color, size, sx, sy, ex, ey] = data;
    
    const startX = (sx / 1000) * this.canvas.width;
    const startY = (sy / 1000) * this.canvas.height;
    const endX = (ex / 1000) * this.canvas.width;
    const endY = (ey / 1000) * this.canvas.height;

    this.ctx.beginPath();
    this.ctx.moveTo(startX, startY);
    this.ctx.lineTo(endX, endY);
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = size;
    this.ctx.lineCap = 'round';
    this.ctx.stroke();
    this.ctx.closePath();
  }

  clear() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
