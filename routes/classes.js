const express = require('express');
const { v4: uuidv4 } = require('uuid');
const router = express.Router();

// In-memory storage (replace with database in production)
const classes = new Map();

// Create a new class
router.post('/create', (req, res) => {
  const { title, instructorId, instructorName, scheduledTime } = req.body;
  
  if (!title || !instructorId || !instructorName) {
    return res.status(400).json({ error: 'Title, instructorId, and instructorName are required' });
  }

  const classId = uuidv4();
  const newClass = {
    id: classId,
    title,
    instructorId,
    instructorName,
    scheduledTime: scheduledTime || new Date(),
    status: 'scheduled',
    createdAt: new Date(),
    maxParticipants: 50 // Default limit
  };

  classes.set(classId, newClass);
  
  console.log(`📚 New class created: ${title} (${classId})`);
  
  res.json({
    success: true,
    class: newClass,
    message: 'Class created successfully'
  });
});

// Get class information
router.get('/:classId', (req, res) => {
  const { classId } = req.params;
  const classInfo = classes.get(classId);
  
  if (!classInfo) {
    return res.status(404).json({ error: 'Class not found' });
  }
  
  res.json({ class: classInfo });
});

// List all classes
router.get('/', (req, res) => {
  const classList = Array.from(classes.values());
  res.json({ classes: classList });
});

// Update class status
router.patch('/:classId/status', (req, res) => {
  const { classId } = req.params;
  const { status } = req.body;
  
  const classInfo = classes.get(classId);
  if (!classInfo) {
    return res.status(404).json({ error: 'Class not found' });
  }
  
  const validStatuses = ['scheduled', 'live', 'ended', 'cancelled'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }
  
  classInfo.status = status;
  classInfo.updatedAt = new Date();
  
  res.json({ 
    success: true, 
    class: classInfo,
    message: `Class status updated to ${status}`
  });
});

// Delete a class
router.delete('/:classId', (req, res) => {
  const { classId } = req.params;
  
  if (!classes.has(classId)) {
    return res.status(404).json({ error: 'Class not found' });
  }
  
  classes.delete(classId);
  console.log(`🗑️ Class deleted: ${classId}`);
  
  res.json({ 
    success: true, 
    message: 'Class deleted successfully' 
  });
});

module.exports = router;