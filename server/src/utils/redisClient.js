import { createClient } from 'redis';

const redisUrl = process.env.REDIS_URL;

export const pubClient = createClient({ 
    url: redisUrl,
    socket: {
        ...(redisUrl?.startsWith("rediss://") ? { tls: true } : {}),
        reconnectStrategy: (retries) => {
            if (retries > 10) return new Error('Redis max retries reached');
            return Math.min(retries * 100, 3000);
        }
    }
});
export const subClient = pubClient.duplicate();

pubClient.on('error', (err) => console.log('Redis Pub Client Error:', err));
subClient.on('error', (err) => console.log('Redis Sub Client Error:', err));

let isConnected = false;

export const connectRedis = async () => {
    if (isConnected) return;
    
    if (!redisUrl) {
        console.error("❌ CRITICAL ERROR: NO REDIS_URL PROVIDED IN .env");
        console.error("❌ Please get a free URL from Upstash and add it to your .env file!");
        process.exit(1); // Force exit if they didn't provide a URL
    }

    await pubClient.connect();
    await subClient.connect();
    isConnected = true;
    console.log('🔗 Connected to Upstash Redis');
};
