import { sessionManager } from "../managers/sessionManager.js";

export const setupSocketHandlers = (io) => {
    io.on("connection", (socket) => {
        console.log(`✅ Client Connected: ${socket.id}`);

        socket.on("session:create", () => {
            const sessionId = sessionManager.createSession(socket.id);
            socket.join(sessionId);
            socket.emit("session:created", { sessionId });
            console.log(`🏠 Session created: ${sessionId} by Host ${socket.id}`);
        });

        socket.on("session:start", () => {
            sessionManager.setSessionActive(socket.id);
            let targetSessionId = null;
            for (const [id, session] of sessionManager.sessions.entries()) {
                if (session.hostId === socket.id) targetSessionId = id;
            }
            if (targetSessionId) {
                io.to(targetSessionId).emit("session:started");
                console.log(`▶️ Session ${targetSessionId} is now ACTIVE (Host is ready)`);
            }
        });

        socket.on("session:join", ({ sessionId, username, deviceId }) => {
            const result = sessionManager.joinSession(sessionId, socket.id, username, deviceId);
            
            if (result.error) {
                socket.emit("session:error", { message: result.error });
                return;
            }

            socket.join(sessionId);
            socket.emit("session:joined", { sessionId, hostId: result.hostId, isActive: result.isActive });
            io.to(result.hostId).emit("participant:joined", { participantId: socket.id, username, deviceId });
            console.log(`🔗 Participant ${username} (${socket.id}) joined session ${sessionId}`);
        });

        // --- HOST MODERATION ---
        socket.on("session:kick", ({ targetId, deviceId, sessionId }) => {
            sessionManager.kickParticipant(sessionId, targetId, deviceId);
            io.to(targetId).emit("session:kicked");
            
            const pSocket = io.sockets.sockets.get(targetId);
            if (pSocket) pSocket.leave(sessionId);
        });

        socket.on("session:mute_remote", ({ targetId }) => {
            io.to(targetId).emit("session:mute_remote");
        });
        
        socket.on("webrtc:mute_status", ({ targetId, isMuted }) => {
            io.to(targetId).emit("webrtc:mute_status", { senderId: socket.id, isMuted });
        });

        // --- WebRTC SIGNALING ---
        socket.on("webrtc:offer", ({ targetId, sdp }) => {
            io.to(targetId).emit("webrtc:offer", { senderId: socket.id, sdp });
        });

        socket.on("webrtc:answer", ({ targetId, sdp }) => {
            io.to(targetId).emit("webrtc:answer", { senderId: socket.id, sdp });
        });

        socket.on("webrtc:ice-candidate", ({ targetId, candidate }) => {
            io.to(targetId).emit("webrtc:ice-candidate", { senderId: socket.id, candidate });
        });

        socket.on("session:leave", () => {
            handleLeave(socket, io, true);
        });

        socket.on("disconnect", () => {
            console.log(`❌ Client Disconnected: ${socket.id}`);
            handleLeave(socket, io, false);
        });
    });
};

function handleLeave(socket, io, isExplicit = false) {
    const result = sessionManager.leaveSession(socket.id);
            
    if (result.destroyed) {
        console.log(`🗑️ Session ${result.sessionId} destroyed (Host left)`);
        io.to(result.sessionId).emit("session:destroyed", { message: "The host ended the session." });
        io.socketsLeave(result.sessionId);
    } else if (result.participantLeft) {
        console.log(`👋 Participant ${result.participantLeft} left session ${result.sessionId} (Explicit: ${isExplicit})`);
        
        if (isExplicit) {
            io.to(result.hostId).emit("participant:left", { participantId: result.participantLeft });
        }
        
        const pSocket = io.sockets.sockets.get(result.participantLeft);
        if (pSocket) pSocket.leave(result.sessionId);
    }
}
