import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { signChatToken } from './_chatToken.js';

//You actually thought the api keys are here? lmao
//You actually thought the api keys are here? lmao


const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;

let supabase = null;
if (supabaseUrl && supabaseKey) {
    supabase = createClient(supabaseUrl, supabaseKey);
} else {
    console.warn('Supabase not configured — using in-memory user store for local testing.');
}


const inMemoryUsers = new Map();

function hashPassword(password, salt = null) {
    salt = salt || crypto.randomBytes(16).toString('hex');
    const iterations = 100000;
    const keylen = 64;
    const digest = 'sha256';
    const derived = crypto.pbkdf2Sync(password, salt, iterations, keylen, digest).toString('hex');
    return `pbkdf2$${iterations}$${salt}$${derived}`;
}

function verifyPassword(password, stored) {
    if (!stored || typeof stored !== 'string') return false;
    const parts = stored.split('$');
    if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
    const iterations = parseInt(parts[1], 10);
    const salt = parts[2];
    const hash = parts[3];
    const hashBuf = Buffer.from(hash, 'hex');
    const derivedBuf = crypto.pbkdf2Sync(password, salt, iterations, hashBuf.length, 'sha256');
    if (derivedBuf.length !== hashBuf.length) return false;
    return crypto.timingSafeEqual(derivedBuf, hashBuf);
}

export default async function handler(req, res) {
    const allowedOrigin = 'https://alobinresume.vercel.app';
    const origin = req.headers.origin;
    if (origin === allowedOrigin || (origin && /^http:\/\/localhost(:\d+)?$/.test(origin))) {
        res.setHeader('Access-Control-Allow-Origin', origin);
    } else {
        res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    }
    res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
    }

    try {
        if (req.method === 'POST') {
            const { username, password } = req.body || {};
            if (!username || !password || typeof username !== 'string' || typeof password !== 'string') {
                return res.status(400).json({ success: false, error: 'Missing username or password' });
            }
            if (username.length > 40 || password.length < 6 || password.length > 128) {
                return res.status(400).json({ success: false, error: 'Invalid username or password length' });
            }


            if (supabase) {
                const { data: rows, error: selectError } = await supabase
                    .from('chat_users')
                    .select('id, username, password_hash')
                    .eq('username', username)
                    .limit(1);

                if (selectError) throw selectError;

                if (rows && rows.length > 0) {
                    const user = rows[0];
                    const ok = verifyPassword(password, user.password_hash);
                    if (!ok) return res.status(401).json({ success: false, error: 'Invalid credentials' });
                    return res.status(200).json({ success: true, isNewUser: false, token: signChatToken(username) });
                }


                const password_hash = hashPassword(password);
                const { data: insertData, error: insertError } = await supabase
                    .from('chat_users')
                    .insert([{ username, password_hash }])
                    .select('id');

                if (insertError) throw insertError;
                return res.status(200).json({ success: true, isNewUser: true, token: signChatToken(username) });
            } else {

                if (inMemoryUsers.has(username)) {
                    const stored = inMemoryUsers.get(username);
                    if (!verifyPassword(password, stored)) {
                        return res.status(401).json({ success: false, error: 'Invalid credentials' });
                    }
                    return res.status(200).json({ success: true, isNewUser: false, token: signChatToken(username) });
                }

                const password_hash = hashPassword(password);
                inMemoryUsers.set(username, password_hash);
                return res.status(200).json({ success: true, isNewUser: true, token: signChatToken(username) });
            }
        }

        return res.status(405).json({ success: false, error: 'Method not allowed' });
    } catch (error) {
        console.error('Auth API error:', error);
        return res.status(500).json({ success: false, error: error.message || 'Internal error' });
    }
}
