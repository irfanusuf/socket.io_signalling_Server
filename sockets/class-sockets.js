const { v4: uuidv4 } = require('uuid');

// Store active classes and connections
const activeClasses = new Map();
const userSessions = new Map();

const setupClassSockets = (io) => {
  io.on('connection', (socket) => {
    console.log('🔌 User connected:', socket.id);

    // Join a class room
    socket.on('join-class', (classData) => {
      const { classId, userId, userName, isInstructor = false } = classData;
      
      if (!classId || !userId || !userName) {
        socket.emit('error', { message: 'Missing required fields' });
        return;
      }

      // Create class if it doesn't exist
      if (!activeClasses.has(classId)) {
        activeClasses.set(classId, {
          id: classId,
          instructor: null,
          students: new Map(),
          chat: [],
          createdAt: new Date()
        });
      }

      const classRoom = activeClasses.get(classId);
      socket.join(classId);
      socket.classId = classId;
      
      // Store user session
      userSessions.set(socket.id, {
        userId,
        userName,
        isInstructor,
        classId,
        joinedAt: new Date()
      });

      if (isInstructor) {
        classRoom.instructor = {
          socketId: socket.id,
          userId,
          userName
        };
        console.log(`👨‍🏫 Instructor ${userName} joined class ${classId}`);
      } else {
        classRoom.students.set(socket.id, {
          socketId: socket.id,
          userId,
          userName,
          joinedAt: new Date()
        });
        console.log(`👨‍🎓 Student ${userName} joined class ${classId}`);
      }

      // Send current class state to the joining user
      socket.emit('class-joined', {
        classId,
        participants: getClassParticipants(classRoom),
        chatHistory: classRoom.chat.slice(-50) // Last 50 messages
      });

      // Notify others about new participant
      socket.to(classId).emit('user-joined', {
        userId,
        userName,
        isInstructor,
        socketId: socket.id,
        participants: getClassParticipants(classRoom)
      });

      updateClassStats();
    });

    // WebRTC Signaling
    socket.on('webrtc-offer', (data) => {
      const { target, offer } = data;
      console.log('📞 WebRTC offer from', socket.id, 'to', target);
      
      socket.to(target).emit('webrtc-offer', {
        offer,
        from: socket.id,
        fromUser: userSessions.get(socket.id)
      });
    });

    socket.on('webrtc-answer', (data) => {
      const { target, answer } = data;
      console.log('📞 WebRTC answer from', socket.id, 'to', target);
      
      socket.to(target).emit('webrtc-answer', {
        answer,
        from: socket.id,
        fromUser: userSessions.get(socket.id)
      });
    });

    socket.on('ice-candidate', (data) => {
      const { target, candidate } = data;
      socket.to(target).emit('ice-candidate', {
        candidate,
        from: socket.id
      });
    });

    // Chat messages
    socket.on('send-chat', (messageData) => {
      const { message, type = 'text' } = messageData;
      const userSession = userSessions.get(socket.id);
      
      if (!userSession || !message) return;

      const classRoom = activeClasses.get(userSession.classId);
      if (!classRoom) return;

      const chatMessage = {
        id: uuidv4(),
        userId: userSession.userId,
        userName: userSession.userName,
        message,
        type,
        timestamp: new Date(),
        isInstructor: userSession.isInstructor
      };

      classRoom.chat.push(chatMessage);

      // Broadcast to all in class
      io.to(userSession.classId).emit('new-chat', chatMessage);
    });

    // Handle user actions
    socket.on('raise-hand', () => {
      const userSession = userSessions.get(socket.id);
      if (!userSession) return;

      io.to(userSession.classId).emit('user-raised-hand', {
        userId: userSession.userId,
        userName: userSession.userName,
        socketId: socket.id
      });
    });

    socket.on('toggle-audio', (data) => {
      const userSession = userSessions.get(socket.id);
      if (!userSession) return;

      io.to(userSession.classId).emit('user-audio-toggled', {
        userId: userSession.userId,
        userName: userSession.userName,
        audioEnabled: data.enabled
      });
    });

    socket.on('toggle-video', (data) => {
      const userSession = userSessions.get(socket.id);
      if (!userSession) return;

      io.to(userSession.classId).emit('user-video-toggled', {
        userId: userSession.userId,
        userName: userSession.userName,
        videoEnabled: data.enabled
      });
    });

    // Instructor controls
    socket.on('mute-user', (data) => {
      const userSession = userSessions.get(socket.id);
      if (!userSession || !userSession.isInstructor) return;

      io.to(data.targetSocketId).emit('force-mute');
      io.to(userSession.classId).emit('user-muted', {
        userId: data.userId,
        userName: data.userName,
        mutedBy: userSession.userName
      });
    });

    socket.on('end-class', () => {
      const userSession = userSessions.get(socket.id);
      if (!userSession || !userSession.isInstructor) return;

      io.to(userSession.classId).emit('class-ended', {
        endedBy: userSession.userName,
        endedAt: new Date()
      });

      // Cleanup class
      activeClasses.delete(userSession.classId);
    });

    // Ping-pong for connection health
    socket.on('ping', () => {
      socket.emit('pong', { timestamp: new Date() });
    });

    // Handle disconnection
    socket.on('disconnect', (reason) => {
      console.log('🔌 User disconnected:', socket.id, reason);
      
      const userSession = userSessions.get(socket.id);
      if (userSession) {
        const classRoom = activeClasses.get(userSession.classId);
        
        if (classRoom) {
          if (userSession.isInstructor) {
            // Instructor left - end class for everyone
            io.to(userSession.classId).emit('class-ended', {
              reason: 'instructor_left',
              endedAt: new Date()
            });
            activeClasses.delete(userSession.classId);
          } else {
            // Student left
            classRoom.students.delete(socket.id);
            socket.to(userSession.classId).emit('user-left', {
              userId: userSession.userId,
              userName: userSession.userName,
              socketId: socket.id
            });
          }
        }
        
        userSessions.delete(socket.id);
        updateClassStats();
      }
    });
  });

  // Helper function to get class participants
  const getClassParticipants = (classRoom) => {
    const participants = [];
    
    if (classRoom.instructor) {
      participants.push({
        ...classRoom.instructor,
        isInstructor: true
      });
    }
    
    classRoom.students.forEach(student => {
      participants.push({
        ...student,
        isInstructor: false
      });
    });
    
    return participants;
  };

  // Update and log class statistics
  const updateClassStats = () => {
    const stats = {
      totalClasses: activeClasses.size,
      totalUsers: userSessions.size,
      classes: Array.from(activeClasses.entries()).map(([classId, classRoom]) => ({
        classId,
        instructor: classRoom.instructor?.userName || 'No instructor',
        studentCount: classRoom.students.size,
        totalParticipants: (classRoom.instructor ? 1 : 0) + classRoom.students.size
      }))
    };
    
    console.log('📊 Current Stats:', JSON.stringify(stats, null, 2));
  };

  // Periodic cleanup of empty classes
  setInterval(() => {
    for (const [classId, classRoom] of activeClasses.entries()) {
      if (!classRoom.instructor && classRoom.students.size === 0) {
        activeClasses.delete(classId);
        console.log(`🧹 Cleaned up empty class: ${classId}`);
      }
    }
  }, 60000); // Every minute

  return io;
};

module.exports = setupClassSockets;