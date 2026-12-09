const loginScreen = document.getElementById("loginScreen");
const registerScreen = document.getElementById("registerScreen");
const chatScreen = document.getElementById("chatScreen");
const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
const showRegister = document.getElementById("showRegister");
const showLogin = document.getElementById("showLogin");
const logoutButton = document.getElementById("logoutButton");
const messageForm = document.getElementById("messageForm");
const messageInput = document.getElementById("messageInput");
const loginMessage = document.getElementById("loginMessage");
const registerMessage = document.getElementById("registerMessage");
const currentUser = document.getElementById("currentUser");
let socket = null;

function showScreen(screen) {
    loginScreen.classList.add("hidden");
    registerScreen.classList.add("hidden");
    chatScreen.classList.add("hidden");
    screen.classList.remove("hidden");
}

showRegister.addEventListener("click", function (event) {
    event.preventDefault();
    loginMessage.textContent = "";
    registerMessage.textContent = "";
    showScreen(registerScreen);
});

showLogin.addEventListener("click", function (event) {
    event.preventDefault();
    loginMessage.textContent = "";
    registerMessage.textContent = "";
    showScreen(loginScreen);
});

registerForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    const phone = document.getElementById("registerPhone").value.trim();
    const password = document.getElementById("registerPassword").value;
    try {
        const response = await fetch("/api/register", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                phone: phone,
                password: password
            })
        });
        const result = await response.json();
        registerMessage.textContent = result.message;
        if (result.success) {
            registerForm.reset();
            setTimeout(function () {
                showScreen(loginScreen);
            }, 1000);
        }
    } catch (error) {
        registerMessage.textContent = "Unable to connect to server";
        console.error(error);
    }
});

loginForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    const phone = document.getElementById("loginPhone").value.trim();
    const password = document.getElementById("loginPassword").value;
    try {
        const response = await fetch("/api/login", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                phone: phone,
                password: password
            })
        });
        const result = await response.json();
        loginMessage.textContent = result.message;
        if (result.success) {
            loginForm.reset();
            await checkLogin();
        }
    } catch (error) {
        loginMessage.textContent = "Unable to connect to server";
        console.error(error);
    }
});

function connectSocket() {
    if (socket) {
        socket.disconnect();
    }
    socket = io();
socket.on("receive_message", async (message) => {
    if (Number(selectedUserId) === Number(message.sender_id)) {
        const messagesContainer = document.getElementById("messages");
        const messageElement = document.createElement("div");
        messageElement.className = "received-message";
        messageElement.textContent = message.message;
        messagesContainer.appendChild(messageElement);
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
        await fetch(`/api/messages/${message.sender_id}/read`, {
            method: "POST"
        });
    }
    await loadConversations();
    });
    socket.on("connect", function () {
        console.log("Connected to P2PChat real-time server");
    });
    socket.on("connect_error", function (error) {
        console.error("Socket connection error:", error.message);
    });
}

async function checkLogin() {
    try {
        const response = await fetch("/api/me");
        const result = await response.json();
        if (result.success) {
            loggedInUserId = result.user.id;
            currentUser.textContent = "Logged in as: " + result.user.phone;
            showScreen(chatScreen);
            connectSocket();
            loadConversations();
        } else {
            showScreen(loginScreen);
        }
    } catch (error) {
        console.error("Session check failed:", error);
        showScreen(loginScreen);
    }
}

logoutButton.addEventListener("click", async function () {
    try {
        const response = await fetch("/api/logout", {
            method: "POST"
        });
        const result = await response.json();
        if (result.success) {
            if (socket) {
               socket.disconnect();
                socket = null;
                }
            selectedUserId = null;
            selectedUserPhone = null;
            loggedInUserId = null;
            showScreen(loginScreen);
        }
    } catch (error) {
        console.error("Logout error:", error);
    }
});

checkLogin();

let selectedUserId = null;
let selectedUserPhone = null;
let loggedInUserId = null;
const searchButton = document.getElementById("searchButton");
const searchPhone = document.getElementById("searchPhone");
const searchResults = document.getElementById("searchResults");

searchButton.addEventListener("click", async function () {
    const phone = searchPhone.value.trim();
    if (!phone) {
        searchResults.textContent = "Please enter a phone number.";
        return;
    }
    searchResults.textContent = "Searching...";
    try {
        const response = await fetch(`/api/users/search?phone=${encodeURIComponent(phone)}`);
        const result = await response.json();
        if (!result.success) {
            searchResults.textContent = result.message;
            return;
        }
        searchResults.replaceChildren();
        if (result.users.length === 0) {
            searchResults.textContent = "No users found.";
            return;
        }
result.users.forEach(function (user) {
    const userContainer = document.createElement("div");
    userContainer.className = "user-result-container";
    const userElement = document.createElement("button");
    userElement.className = "user-result";
    userElement.textContent = user.display_name + " (" + user.phone + ")";
    userElement.type = "button";
   userElement.addEventListener("click", function () {
    selectedUserId = user.id;
    selectedUserPhone = user.phone;
    const chatHeader = document.getElementById("chatHeader");
    chatHeader.textContent = "Chat with " + user.display_name;
    loadMessages(selectedUserId);
});
    const saveButton = document.createElement("button");
    saveButton.type = "button";
    saveButton.className = "save-contact-button";
    saveButton.textContent = "Save Name";
    saveButton.addEventListener("click", async function () {
        const displayName = prompt("Enter a name for this contact:");
        if (!displayName || !displayName.trim()) {
            return;
        }
        try {
            const response = await fetch("/api/contacts", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    contactId: user.id,
                    displayName: displayName.trim()
                })
            });
            const result = await response.json();
            if (!result.success) {
                alert(result.message);
                return;
            }
            alert("Contact name saved successfully!");
            loadConversations();
        } catch (error) {
            console.error("Save contact error:", error);
            alert("Unable to save contact name.");
        }
    });
    userContainer.appendChild(userElement);
    userContainer.appendChild(saveButton);
    searchResults.appendChild(userContainer);
    searchResults.appendChild(userElement);
});
    } catch (error) {
        console.error("Search error:", error);
        searchResults.textContent = "Unable to search users.";
    }
});

messageForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (!selectedUserId) {
        alert("Please select a user first.");
        return;
    }
    const message = messageInput.value.trim();
    if (!message) {
        return;
    }
    try {
        const response = await fetch("/api/messages", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                receiverId: selectedUserId,
                message: message
            })
        });
        const result = await response.json();
        if (!result.success) {
            alert(result.message);
            return;
        }
        const messageElement = document.createElement("div");
        messageElement.className = "sent-message";
        messageElement.textContent = result.data.message;
        document.getElementById("messages").appendChild(messageElement);
        messageInput.value = "";
    } catch (error) {
        console.error("Message sending error:", error);
        alert("Unable to send message");
    }
});

async function loadMessages(userId) {
    const messagesContainer = document.getElementById("messages");
    messagesContainer.textContent = "Loading messages...";
    try {
            await fetch(`/api/messages/${userId}/read`, {
            method: "POST"
        });
        const response = await fetch(`/api/messages/${userId}`);
        const result = await response.json();
        if (!result.success) {
            messagesContainer.textContent = result.message;
            return;
        }
        messagesContainer.replaceChildren();
        if (result.messages.length === 0) {
            messagesContainer.textContent = "No messages yet. Say hello!";
            return;
        }
        result.messages.forEach(function (message) {
            const messageElement = document.createElement("div");
            if (message.sender_id === loggedInUserId) {
                messageElement.className = "sent-message";
            } else {
                messageElement.className = "received-message";
            }
            messageElement.textContent = message.message;
            messagesContainer.appendChild(messageElement);
        });
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    } catch (error) {
        console.error("Loading messages error:", error);
        messagesContainer.textContent = "Unable to load messages.";
    }
    await loadConversations();
}

async function loadConversations() {
    const conversationList = document.getElementById("conversationList");
    try {
        const response = await fetch("/api/conversations");
        const data = await response.json();
        if (!data.success) {
            conversationList.textContent = "Unable to load conversations";
            return;
        }
        conversationList.innerHTML = "";
        if (data.conversations.length === 0) {
            conversationList.textContent = "No conversations yet.";
            return;
        }
        data.conversations.forEach((user) => {
            const conversationItem = document.createElement("div");
            conversationItem.className = "conversation-item";
            const phone = document.createElement("strong");
            phone.textContent = user.display_name;
            const preview = document.createElement("p");
            preview.textContent = user.last_message || "No messages";
            conversationItem.appendChild(phone);
            conversationItem.appendChild(preview);
            if (user.unread_count > 0) {
                const badge = document.createElement("span");
                badge.className = "unread-badge";
                badge.textContent = user.unread_count;
                conversationItem.appendChild(badge);
            }
            conversationItem.addEventListener("click", () => {
                selectedUserId = user.id;
                selectedUserPhone = user.phone;
                document.getElementById("chatHeader").textContent =user.display_name;
                loadMessages(user.id);
            });
            conversationList.appendChild(conversationItem);
        });
    } catch (error) {
        console.error("Conversation loading error:", error);
        conversationList.textContent = "Unable to load conversations";
    }
}
