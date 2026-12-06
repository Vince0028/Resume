import crypto from 'crypto';

function getSigningSecret() {
    return (
        process.env.CHAT_TOKEN_SECRET ||
        process.env.SUPABASE_KEY ||
        process.env.SUPABASE_ANON_KEY ||
        process.env.VITE_SUPABASE_ANON_KEY ||
        'local-dev-only-secret'
    );
}

export function signChatToken(username) {
    const payload = Buffer.from(
        JSON.stringify({ username, exp: Date.now() + 24 * 60 * 60 * 1000 })
    ).toString('base64url');
    const sig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
    return `${payload}.${sig}`;
}

export function verifyChatToken(token, expectedUsername) {
    if (!token || typeof token !== 'string') return false;
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [payload, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        return false;
    }
    try {
        const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        return data.username === expectedUsername && typeof data.exp === 'number' && data.exp > Date.now();
    } catch {
        return false;
    }
}
