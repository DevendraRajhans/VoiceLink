import { generateSessionId } from "../utils/generateId.js";
import { pubClient as redis } from "../utils/redisClient.js";

class SessionManager {
    async createSession(hostSocketId) {
        let sessionId;
        let exists = true;
        
        do {
            sessionId = generateSessionId();
            exists = await redis.exists(`session:${sessionId}`);
        } while (exists);

        // Store session metadata in a Redis Hash
        await redis.hSet(`session:${sessionId}`, {
            hostId: hostSocketId,
            isActive: "false"
        });
        
        // Map host socket to this session for easy lookup on disconnect
        await redis.set(`host:${hostSocketId}`, sessionId);

        // Automatically expire session after 24 hours just to prevent zombie rooms
        await redis.expire(`session:${sessionId}`, 86400);

        return sessionId;
    }

    async joinSession(sessionId, participantSocketId, username, deviceId) {
        const sessionExists = await redis.exists(`session:${sessionId}`);
        
        if (!sessionExists) {
            return { error: "Session does not exist." };
        }

        const isBlocked = await redis.sIsMember(`session:${sessionId}:blocked`, deviceId);
        if (isBlocked) {
            return { error: "You have been blocked from this room by the host." };
        }

        // Add to participants Hash
        await redis.hSet(`session:${sessionId}:participants`, participantSocketId, JSON.stringify({ username, deviceId }));
        
        // Map socket to session for disconnect lookup
        await redis.set(`socket:${participantSocketId}`, sessionId);

        const hostId = await redis.hGet(`session:${sessionId}`, "hostId");
        const isActiveStr = await redis.hGet(`session:${sessionId}`, "isActive");

        return { 
            hostId, 
            isActive: isActiveStr === "true" 
        };
    }

    async kickParticipant(sessionId, participantId, deviceId) {
        await redis.sAdd(`session:${sessionId}:blocked`, deviceId);
        await redis.expire(`session:${sessionId}:blocked`, 86400);
        await redis.hDel(`session:${sessionId}:participants`, participantId);
        await redis.del(`socket:${participantId}`);
    }

    async getHostSession(hostSocketId) {
        return await redis.get(`host:${hostSocketId}`);
    }

    async isParticipantInSession(sessionId, participantId) {
        return await redis.hExists(`session:${sessionId}:participants`, participantId);
    }

    async getSessionStatus(sessionId) {
        const exists = await redis.exists(`session:${sessionId}`);
        if (!exists) return { exists: false, isActive: false };
        const isActiveStr = await redis.hGet(`session:${sessionId}`, "isActive");
        return { exists: true, isActive: isActiveStr === "true" };
    }

    async setSessionActive(hostSocketId) {
        const sessionId = await redis.get(`host:${hostSocketId}`);
        if (sessionId) {
            await redis.hSet(`session:${sessionId}`, "isActive", "true");
            return sessionId;
        }
        return null;
    }

    async leaveSession(socketId) {
        // Check if it's a host leaving
        const hostSessionId = await redis.get(`host:${socketId}`);
        if (hostSessionId) {
            // Destroy everything related to this session in Redis
            await redis.del(`session:${hostSessionId}`);
            await redis.del(`session:${hostSessionId}:participants`);
            await redis.del(`session:${hostSessionId}:blocked`);
            await redis.del(`host:${socketId}`);
            return { sessionId: hostSessionId, destroyed: true };
        }

        // Check if it's a participant leaving
        const participantSessionId = await redis.get(`socket:${socketId}`);
        if (participantSessionId) {
            await redis.hDel(`session:${participantSessionId}:participants`, socketId);
            await redis.del(`socket:${socketId}`);
            
            const hostId = await redis.hGet(`session:${participantSessionId}`, "hostId");
            return { sessionId: participantSessionId, participantLeft: socketId, hostId };
        }

        return { notFound: true };
    }
}

export const sessionManager = new SessionManager();
