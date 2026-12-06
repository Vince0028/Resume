
function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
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

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const { name, email, message } = req.body || {};

    if (!name || !email || !message || typeof name !== 'string' || typeof email !== 'string' || typeof message !== 'string') {
        return res.status(400).json({ error: 'Missing required fields' });
    }
    if (name.trim().length > 80 || email.trim().length > 120 || message.trim().length > 2000) {
        return res.status(400).json({ error: 'Input exceeds maximum length' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        return res.status(400).json({ error: 'Invalid email address' });
    }

    const safeName = escapeHtml(name.trim());
    const safeEmail = escapeHtml(email.trim());
    const safeMessage = escapeHtml(message.trim()).replace(/\n/g, '<br>');
    const safeSubjectName = name.trim().replace(/[\r\n]/g, ' ').slice(0, 80);

    const apiKey = process.env.BREVO_API_KEY;
    if (!apiKey) {
        return res.status(500).json({ error: 'Server misconfiguration: No API Key' });
    }

    try {
        const response = await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            headers: {
                'accept': 'application/json',
                'api-key': apiKey,
                'content-type': 'application/json'
            },
            body: JSON.stringify({
                sender: {
                    name: "Portfolio Guestbook",
                    email: "alobinvince@gmail.com"
                },
                to: [
                    {
                        email: "alobinvince@gmail.com",
                        name: "Vince Nelmar Alobin"
                    }
                ],
                replyTo: {
                    email: email.trim(),
                    name: safeSubjectName
                },
                subject: `New Guestbook Message from ${safeSubjectName}`,
                htmlContent: `
                    <html>
                        <body>
                            <h1>New Guestbook Message</h1>
                            <p><strong>Name:</strong> ${safeName}</p>
                            <p><strong>Email:</strong> ${safeEmail}</p>
                            <p><strong>Message:</strong></p>
                            <blockquote style="border-left: 4px solid #ccc; padding-left: 10px; color: #555;">
                                ${safeMessage}
                            </blockquote>
                        </body>
                    </html>
                `
            })
        });

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(JSON.stringify(errorData));
        }

        return res.status(200).json({ success: true });

    } catch (error) {
        console.error('Brevo API Error:', error);
        return res.status(500).json({ error: 'Failed to send email', details: error.message });
    }
}
