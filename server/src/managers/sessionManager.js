import { generateSessionId } from "../utils/generateId.js";

class SessionManager {
    constructor() {
        this.sessions = new Map();
    }

    createSession(hostSocketId) {
        let sessionId;
        do {
            sessionId = generateSessionId();
        } while (this.sessions.has(sessionId));

        this.sessions.set(sessionId, {
            hostId: hostSocketId,
            participants: new Map(),
            blockedDevices: new Set(),
            isActive: false
        });

        return sessionId;
    }

    joinSession(sessionId, participantSocketId, username, deviceId) {
        const session = this.sessions.get(sessionId);
        
        if (!session) {
            return { error: "Session does not exist." };
        }

        if (session.blockedDevices.has(deviceId)) {
            return { error: "You have been blocked from this room by the host." };
        }

        session.participants.set(participantSocketId, { username, deviceId });

        return { 
            hostId: session.hostId, 
            isActive: session.isActive 
        };
    }

    kickParticipant(sessionId, participantId, deviceId) {
        const session = this.sessions.get(sessionId);
        if (!session) return;
        
        session.blockedDevices.add(deviceId);
        session.participants.delete(participantId);
    }

    setSessionActive(hostSocketId) {
        for (const session of this.sessions.values()) {
            if (session.hostId === hostSocketId) {
                session.isActive = true;
            }
        }
    }

    leaveSession(socketId) {
        for (const [sessionId, session] of this.sessions.entries()) {
            if (session.hostId === socketId) {
                this.sessions.delete(sessionId);
                return { sessionId, destroyed: true };
            }

            if (session.participants.has(socketId)) {
                session.participants.delete(socketId);
                return { sessionId, participantLeft: socketId, hostId: session.hostId };
            }
        }
        return { notFound: true };
    }
}

export const sessionManager = new SessionManager();
