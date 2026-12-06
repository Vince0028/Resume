import { createClient } from '@supabase/supabase-js';
import { verifyChatToken } from './_chatToken.js';

//You actually thought the api keys are here? lmao
//You actually thought the api keys are here? lmao


const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;

let supabase = null;
if (supabaseUrl && supabaseKey) {
    supabase = createClient(supabaseUrl, supabaseKey);
} else {
    console.warn('Supabase not configured — using in-memory message store for local testing.');
}

const inMemoryStore = {
    messages: [],
    insert(message) {
        this.messages.push(message);
        return [message];
    },
    select() {
        return this.messages.slice();
    },
    findRecentByUsername(username, sinceIso) {
        return this.messages.filter(m => m.username === username && m.created_at >= sinceIso);
    }
};

export default async function handler(req, res) {
    const allowedOrigin = 'https://alobinresume.vercel.app';
    const origin = req.headers.origin;
    if (origin === allowedOrigin || (origin && /^http:\/\/localhost(:\d+)?$/.test(origin))) {
        res.setHeader('Access-Control-Allow-Origin', origin);
    } else {
        res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,POST,PUT');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
    }

    try {

        if (req.method === 'GET') {
            if (supabase) {
                const { data, error } = await supabase
                    .from('messages')
                    .select('*')
                    .order('created_at', { ascending: true })
                    .limit(50);

                if (error) throw error;
                return res.status(200).json(data);
            } else {

                const msgs = inMemoryStore.select().sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, 50);
                return res.status(200).json(msgs);
            }
        }


        if (req.method === 'POST') {
            const { username, content } = req.body || {};

            if (!username || !content || typeof username !== 'string' || typeof content !== 'string') {
                return res.status(400).json({ error: 'Missing username or content' });
            }
            if (username.length > 40 || content.length > 1000) {
                return res.status(400).json({ error: 'Input exceeds maximum length' });
            }

            const authHeader = req.headers.authorization || '';
            const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
            if (!verifyChatToken(bearerToken, username)) {
                return res.status(401).json({ error: 'Unauthorized: invalid or expired chat session.' });
            }


            const BAD_WORDS = [

                'fuck', 'shit', 'bitch', 'asshole', 'damn', 'dick', 'pussy', 'cunt', 'bastard', 'idiot', 'stupid', 'whore', 'slut',

                'putangina', 'putang ina', 'tangina', 'tang ina', 'gago', 'tanga', 'bobo', 'inutil', 'tarantado', 'ulol', 'ulul', 'olol', 'buwisit', 'leche', 'puki', 'tite', 'kantot', 'hindot', 'kupal', 'hayop', 'siraulo', 'gaga', 'pokpok', 'pakyu', 'pak yu'
            ];

            function filterProfanity(text) {
                let filtered = text;
                BAD_WORDS.forEach(word => {
                    const regex = new RegExp(`\\b${word}\\b`, 'gi');
                    filtered = filtered.replace(regex, '*'.repeat(word.length));
                });
                return filtered;
            }

            const cleanContent = filterProfanity(content);


            const now = new Date().toISOString();

            if (supabase) {

                const { data: userRows, error: userError } = await supabase
                    .from('chat_users')
                    .select('id')
                    .eq('username', username)
                    .limit(1);

                if (userError) throw userError;
                if (!userRows || userRows.length === 0) {
                    return res.status(401).json({ error: 'Unknown user. Please register/login first.' });
                }

                const { data, error } = await supabase
                    .from('messages')
                    .insert([{ username, content: cleanContent, created_at: now }])
                    .select();

                if (error) throw error;

                return res.status(200).json(data);
            } else {
                const id = `local-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
                const inserted = { id, username, content: cleanContent, created_at: now };
                inMemoryStore.insert(inserted);
                return res.status(200).json([inserted]);
            }
        }


        if (req.method === 'PUT') {
            const { username } = req.body;

            if (!username) {
                return res.status(400).json({ error: 'Missing username' });
            }


            const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();

            if (supabase) {
                const { data, error } = await supabase
                    .from('messages')
                    .select('username')
                    .eq('username', username)
                    .gte('created_at', fiveMinutesAgo)
                    .limit(1);

                if (error) throw error;

                const isTaken = data && data.length > 0;
                return res.status(200).json({ isTaken });
            } else {
                const recent = inMemoryStore.findRecentByUsername(username, fiveMinutesAgo);
                const isTaken = recent && recent.length > 0;
                return res.status(200).json({ isTaken });
            }
        }

        return res.status(405).json({ error: 'Method not allowed' });
    } catch (error) {
        console.error('API Error:', error);
        return res.status(500).json({ error: error.message });
    }
}
