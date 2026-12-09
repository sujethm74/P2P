const path = require("path");
const bcrypt = require("bcrypt");
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const session = require("express-session");
const db = require("./database");
const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const sessionMiddleware = session({
    secret: "p2pchat_secret_key",
    resave: false,
    saveUninitialized: false
});

app.use(sessionMiddleware);
io.engine.use(sessionMiddleware);

io.use((socket, next) => {
    const userId = socket.request.session?.userId;
    if (!userId) {
        return next(new Error("Unauthorized"));
    }
    next();
});

io.on("connection", (socket) => {
    const userId = socket.request.session.userId;
    socket.join(`user:${userId}`);
    console.log("User connected to chat:", userId);
    socket.on("disconnect", () => {
        console.log("User disconnected:", userId);
    });
});

app.post("/api/register", async (req, res) => {
    try {
        const { phone, password } = req.body;
        if (!phone || !password) {
            return res.status(400).json({
                success: false,
                message: "All fields are required"
            });
        }
        if (!/^\d{10}$/.test(phone)) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid 10-digit phone number"
            });
        }
        if (password.length < 8) {
            return res.status(400).json({
                success: false,
                message: "Password must contain at least 8 characters"
            });
        }
        const existingUser = db.prepare(
            "SELECT id FROM users WHERE phone = ?"
        ).get(phone);
        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "Phone number already registered"
            });
        }
        const hashedPassword = await bcrypt.hash(password, 10);
        db.prepare(`
            INSERT INTO users (phone, password)
            VALUES (?, ?)
        `).run(phone, hashedPassword);
        res.status(201).json({
            success: true,
            message: "Registration successful"
        });
    } catch (error) {
        console.error("Registration error:", error);
        res.status(500).json({
            success: false,
            message: "Something went wrong"
        });
    }
});

app.post("/api/login", async (req, res) => {
    try {
        const { phone, password } = req.body;
        if (!phone || !password) {
            return res.status(400).json({
                success: false,
                message: "Phone and password are required"
            });
        }
        const user = db.prepare(
            "SELECT * FROM users WHERE phone = ?"
        ).get(phone);
        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Invalid phone number or password"
            });
        }
        const isMatch = await bcrypt.compare(
            password,
            user.password
        );
        if (!isMatch) {
            return res.status(401).json({
                success: false,
                message: "Invalid phone number or password"
            });
        }
        req.session.regenerate((err) => {
            if (err) {
                return res.status(500).json({
                    success: false,
                    message: "Session creation failed"
                });
            }
            req.session.userId = user.id;
            req.session.save((err) => {
                if (err) {
                    return res.status(500).json({
                        success: false,
                        message: "Session save failed"
                    });
                }
                res.json({
                    success: true,
                    message: "Login successful",
                    user: {
                        id: user.id,
                        phone: user.phone
                    }
                });
            });
        });
    } catch (error) {
        console.error("Login error:", error);
        res.status(500).json({
            success: false,
            message: "Something went wrong"
        });
    }
});

app.get("/api/users/search", (req, res) => {
    try {
        if (!req.session.userId) {
            return res.status(401).json({
                success: false,
                message: "Please login first"
            });
        }
        const currentUserId = req.session.userId;
        const searchTerm = String(req.query.phone || "").trim();
        if (!searchTerm) {
            return res.json({
                success: true,
                users: []
            });
        }
        const users = db.prepare(`
            SELECT
                users.id,
                users.phone,
                COALESCE(contacts.display_name, users.phone) AS display_name
            FROM users
            LEFT JOIN contacts
                ON contacts.contact_id = users.id
                AND contacts.owner_id = ?
            WHERE users.id != ?
            AND (
                users.phone LIKE ?
                OR contacts.display_name LIKE ?
            )
            ORDER BY users.phone
            LIMIT 10
        `).all(
            currentUserId,
            currentUserId,
            `%${searchTerm}%`,
            `%${searchTerm}%`
        );
        res.json({
            success: true,
            users: users
        });
    } catch (error) {
        console.error("User search error:", error);
        res.status(500).json({
            success: false,
            message: "Unable to search users"
        });
    }
});

app.post("/api/messages", (req, res) => {
    try {
        if (!req.session.userId) {
            return res.status(401).json({
                success: false,
                message: "Please login first"
            });
        }
        const { receiverId, message } = req.body;
        if (!Number.isInteger(receiverId) || receiverId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid receiver"
            });
        }
        if (typeof message !== "string" || !message.trim()) {
            return res.status(400).json({
                success: false,
                message: "Message cannot be empty"
            });
        }
        if (message.trim().length > 2000) {
            return res.status(400).json({
                success: false,
                message: "Message is too long"
            });
        }
        if (receiverId === req.session.userId) {
            return res.status(400).json({
                success: false,
                message: "You cannot message yourself"
            });
        }
        const receiver = db.prepare(
            "SELECT id FROM users WHERE id = ?"
        ).get(receiverId);
        if (!receiver) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }
        const result = db.prepare(`
            INSERT INTO messages (sender_id, receiver_id, message)
            VALUES (?, ?, ?)
        `).run(
            req.session.userId,
            receiverId,
            message.trim()
        );
        const savedMessage = db.prepare(`
            SELECT id, sender_id, receiver_id, message, created_at
            FROM messages
            WHERE id = ?
        `).get(result.lastInsertRowid);
        io.to(`user:${receiverId}`).emit(
            "receive_message",
            savedMessage
        );
        res.status(201).json({
            success: true,
            message: "Message sent successfully",
            data: savedMessage
        });
    } catch (error) {
        console.error("Send message error:", error);
        res.status(500).json({
            success: false,
            message: "Unable to send message"
        });
    }
});

app.post("/api/contacts", (req, res) => {
    try {
        if (!req.session.userId) {
            return res.status(401).json({
                success: false,
                message: "Please login first"
            });
        }
        const ownerId = req.session.userId;
        const contactId = Number(req.body.contactId);
        const displayName = String(req.body.displayName || "").trim();
        if (!Number.isInteger(contactId) || contactId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid contact"
            });
        }
        if (contactId === ownerId) {
            return res.status(400).json({
                success: false,
                message: "You cannot save yourself"
            });
        }
        if (!displayName || displayName.length > 50) {
            return res.status(400).json({
                success: false,
                message: "Name must contain 1 to 50 characters"
            });
        }
        const contact = db.prepare(
            "SELECT id FROM users WHERE id = ?"
        ).get(contactId);
        if (!contact) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }
        db.prepare(`
            INSERT INTO contacts (owner_id, contact_id, display_name)
            VALUES (?, ?, ?)
            ON CONFLICT(owner_id, contact_id)
            DO UPDATE SET display_name = excluded.display_name
        `).run(ownerId, contactId, displayName);
        res.json({
            success: true,
            message: "Contact name saved successfully"
        });
    } catch (error) {
        console.error("Save contact error:", error);
        res.status(500).json({
            success: false,
            message: "Unable to save contact name"
        });
    }
});

app.get("/api/conversations", (req, res) => {
    try {
        if (!req.session.userId) {
            return res.status(401).json({
                success: false,
                message: "Please login first"
            });
        }
        const currentUserId = req.session.userId;
        const conversations = db.prepare(`
            SELECT
                users.id,
                users.phone,
                COALESCE(contacts.display_name, users.phone) AS display_name,
                (
                    SELECT message
                    FROM messages
                    WHERE
                        (sender_id = users.id AND receiver_id = ?)
                        OR
                        (sender_id = ? AND receiver_id = users.id)
                    ORDER BY id DESC
                    LIMIT 1
                ) AS last_message,
                (
                    SELECT created_at
                    FROM messages
                    WHERE
                        (sender_id = users.id AND receiver_id = ?)
                        OR
                        (sender_id = ? AND receiver_id = users.id)
                    ORDER BY id DESC
                    LIMIT 1
                ) AS last_message_time,
                (
                    SELECT COUNT(*)
                    FROM messages
                    WHERE sender_id = users.id
                    AND receiver_id = ?
                    AND read_at IS NULL
                ) AS unread_count
            FROM users
            LEFT JOIN contacts
            ON contacts.contact_id = users.id
            AND contacts.owner_id = ?
            WHERE users.id IN (
                SELECT receiver_id
                FROM messages
                WHERE sender_id = ?
                UNION
                SELECT sender_id
                FROM messages
                WHERE receiver_id = ?
            )
            ORDER BY last_message_time DESC
        `).all(
            currentUserId,
            currentUserId,
            currentUserId,
            currentUserId,
            currentUserId,
            currentUserId,
            currentUserId,
            currentUserId
        );
        res.json({
            success: true,
            conversations: conversations
        });
    } catch (error) {
        console.error("Conversation error:", error);
        res.status(500).json({
            success: false,
            message: "Unable to load conversations"
        });
    }
});

app.post("/api/messages/:userId/read", (req, res) => {
    try {
        if (!req.session.userId) {
            return res.status(401).json({
                success: false,
                message: "Please login first"
            });
        }
        const currentUserId = req.session.userId;
        const senderId = Number(req.params.userId);
        if (!Number.isInteger(senderId) || senderId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID"
            });
        }
        db.prepare(`
            UPDATE messages
            SET read_at = CURRENT_TIMESTAMP
            WHERE sender_id = ?
            AND receiver_id = ?
            AND read_at IS NULL
        `).run(senderId, currentUserId);
        res.json({
            success: true,
            message: "Messages marked as read"
        });
    } catch (error) {
        console.error("Mark as read error:", error);
        res.status(500).json({
            success: false,
            message: "Unable to mark messages as read"
        });
    }
});

app.get("/api/messages/:userId", (req, res) => {
    try {
        if (!req.session.userId) {
            return res.status(401).json({
                success: false,
                message: "Please login first"
            });
        }
        const currentUserId = req.session.userId;
        const otherUserId = Number(req.params.userId);
        if (!Number.isInteger(otherUserId) || otherUserId <= 0 ||
            otherUserId === currentUserId) {
            return res.status(400).json({
                success: false,
                message: "Invalid user"
            });
        }
        const otherUser = db.prepare(
            "SELECT id FROM users WHERE id = ?"
        ).get(otherUserId);
        if (!otherUser) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }
        const messages = db.prepare(`
            SELECT id, sender_id, receiver_id, message, created_at
            FROM messages
            WHERE
                (sender_id = ? AND receiver_id = ?)
                OR
                (sender_id = ? AND receiver_id = ?)
            ORDER BY id ASC
        `).all(
            currentUserId,
            otherUserId,
            otherUserId,
            currentUserId
        );
        res.json({
            success: true,
            messages: messages
        });
    } catch (error) {
        console.error("Message history error:", error);
        res.status(500).json({
            success: false,
            message: "Unable to load messages"
        });
    }
});

app.get("/api/me", (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({
            success: false,
            message: "Please login first"
        });
    }
    const user = db.prepare(
        "SELECT id, phone FROM users WHERE id = ?"
    ).get(req.session.userId);
    if (!user) {
        return res.status(404).json({
            success: false,
            message: "User not found"
        });
    }
    res.json({
        success: true,
        user: user
    });
});

app.post("/api/logout", (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.status(500).json({
                success: false,
                message: "Logout failed"
            });
        }
        res.clearCookie("connect.sid");
        res.json({
            success: true,
            message: "Logout successful"
        });
    });
});

app.use(express.static(path.join(__dirname, "../frontend")));

const PORT = 3000;

server.listen(PORT, () => {
    console.log(`P2PChat server running at http://localhost:${PORT}`);
});