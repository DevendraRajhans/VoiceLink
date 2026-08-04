import crypto from "crypto";

/**
 * Generates a random 6-character uppercase string.
 * Used for creating unique session IDs.
 * 
 * @returns {string} 6-character session ID
 */
export const generateSessionId = () => {
    // Generates 3 bytes of random data and converts it to a 6-character hex string.
    return crypto.randomBytes(3).toString("hex").toUpperCase();
};
