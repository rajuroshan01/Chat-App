import React, { useState, useEffect, useRef } from 'react';

export default const ChatVerse = () => {
  const [user, setUser] = useState(null);
  const [username, setUsername] = useState('');
  const [activeUsers, setActiveUsers] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [currentRoom, setCurrentRoom] = useState(null);
  const [privateChats, setPrivateChats] = useState(new Map());
  const [currentPrivateChat, setCurrentPrivateChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messageInput, setMessageInput] = useState('');
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomDesc, setNewRoomDesc] = useState('');
  const [typingUsers, setTypingUsers] = useState(new Set());
  const [view, setView] = useState('rooms'); // 'rooms' or 'private'
  const [connectionStatus, setConnectionStatus] = useState('disconnected');
  
  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const wsRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const userIdRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // WebSocket connection management
  const connectWebSocket = () => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      return;
    }

    try {
      wsRef.current = new WebSocket('ws://localhost:5000');
      
      wsRef.current.onopen = () => {
        setConnectionStatus('connected');
        console.log('Connected to ChatVerse server');
        
        // Re-join app if user was already logged in
        if (user) {
          const userData = {
            ...user,
            userId: userIdRef.current
          };
          sendMessage('join_app', userData);
        }
      };

      wsRef.current.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          handleWebSocketMessage(data);
        } catch (error) {
          console.error('Error parsing WebSocket message:', error);
        }
      };

      wsRef.current.onclose = () => {
        setConnectionStatus('disconnected');
        console.log('Disconnected from ChatVerse server');
        
        // Attempt to reconnect after 3 seconds
        reconnectTimeoutRef.current = setTimeout(() => {
          if (user) {
            connectWebSocket();
          }
        }, 3000);
      };

      wsRef.current.onerror = (error) => {
        console.error('WebSocket error:', error);
        setConnectionStatus('error');
      };
    } catch (error) {
      console.error('Failed to connect WebSocket:', error);
      setConnectionStatus('error');
    }
  };

  const sendMessage = (type, data) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type, data }));
    }
  };

  const handleWebSocketMessage = (message) => {
    const { type, data } = message;

    switch (type) {
      case 'user_connected':
        userIdRef.current = data.userId;
        break;
        
      case 'users_update':
        setActiveUsers(data);
        break;
        
      case 'rooms_update':
        setRooms(data);
        break;
        
      case 'room_created':
        setCurrentRoom(data);
        setView('rooms');
        setMessages([]);
        break;

      case 'room_messages':
        if (data.roomId === currentRoom?.id) {
          setMessages(data.messages);
        }
        break;

      case 'new_room_message':
        if (data.roomId === currentRoom?.id) {
          setMessages(prev => [...prev, data.message]);
        }
        break;

      case 'private_chat_started':
        setPrivateChats(prev => {
          const updated = new Map(prev);
          updated.set(data.chatId, {
            id: data.chatId,
            participant: data.participant,
            messages: data.messages
          });
          return updated;
        });
        
        if (!currentPrivateChat) {
          setCurrentPrivateChat(data.chatId);
          setMessages(data.messages);
          setView('private');
        }
        break;

      case 'new_private_message':
        setPrivateChats(prev => {
          const updated = new Map(prev);
          const chat = updated.get(data.chatId);
          if (chat) {
            chat.messages = [...chat.messages, data.message];
          }
          return updated;
        });
        
        if (data.chatId === currentPrivateChat) {
          setMessages(prev => [...prev, data.message]);
        }
        break;

      case 'user_typing':
        setTypingUsers(prev => new Set(prev).add(data.user.id));
        break;

      case 'user_stop_typing':
        setTypingUsers(prev => {
          const updated = new Set(prev);
          updated.delete(data.user.id);
          return updated;
        });
        break;

      default:
        console.log('Unknown message type:', type, data);
    }
  };

  const joinApp = () => {
    if (username.trim()) {
      const userData = {
        username: username.trim(),
        avatar: '👤'
      };
      setUser(userData);
      connectWebSocket();
    }
  };

  const createRoom = () => {
    if (newRoomName.trim()) {
      sendMessage('create_room', {
        name: newRoomName.trim(),
        description: newRoomDesc.trim()
      });
      setNewRoomName('');
      setNewRoomDesc('');
      setShowCreateRoom(false);
    }
  };

  const joinRoom = (room) => {
    setCurrentRoom(room);
    setCurrentPrivateChat(null);
    setView('rooms');
    setMessages([]);
    sendMessage('join_room', { roomId: room.id });
  };

  const startPrivateChat = (targetUser) => {
    sendMessage('start_private_chat', { targetUserId: targetUser.id });
  };

  const switchToPrivateChat = (chatId) => {
    const chat = privateChats.get(chatId);
    if (chat) {
      setCurrentPrivateChat(chatId);
      setCurrentRoom(null);
      setView('private');
      setMessages(chat.messages);
    }
  };

  const sendChatMessage = () => {
    if (messageInput.trim()) {
      if (currentRoom) {
        sendMessage('room_message', {
          roomId: currentRoom.id,
          message: messageInput.trim()
        });
      } else if (currentPrivateChat) {
        sendMessage('private_message', {
          chatId: currentPrivateChat,
          message: messageInput.trim()
        });
      }
      setMessageInput('');
    }
  };

  const handleTyping = () => {
    if (currentRoom) {
      sendMessage('typing_start', { roomId: currentRoom.id });
    } else if (currentPrivateChat) {
      sendMessage('typing_start', { chatId: currentPrivateChat });
    }

    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      if (currentRoom) {
        sendMessage('typing_stop', { roomId: currentRoom.id });
      } else if (currentPrivateChat) {
        sendMessage('typing_stop', { chatId: currentPrivateChat });
      }
    }, 1000);
  };

  const formatTime = (timestamp) => {
    return new Date(timestamp).toLocaleTimeString([], { 
      hour: '2-digit', 
      minute: '2-digit' 
    });
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, []);

  if (!user) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-900 via-purple-900 to-indigo-900 flex items-center justify-center">
        <div className="bg-white/10 backdrop-blur-lg rounded-2xl p-8 shadow-2xl border border-white/20">
          <h1 className="text-4xl font-bold text-white mb-8 text-center">
            🚀 ChatVerse
          </h1>
          <div className="space-y-4">
            <input
              type="text"
              placeholder="Enter your username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && joinApp()}
              className="w-full px-4 py-3 rounded-lg bg-white/20 border border-white/30 text-white placeholder-white/70 focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
            <button
              onClick={joinApp}
              className="w-full py-3 bg-gradient-to-r from-blue-500 to-purple-600 text-white rounded-lg font-semibold hover:from-blue-600 hover:to-purple-700 transition-all duration-200 transform hover:scale-105"
            >
              Join ChatVerse
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 flex">
      {/* Sidebar */}
      <div className="w-80 bg-white border-r border-gray-200 flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-gray-200 bg-gradient-to-r from-blue-500 to-purple-600">
          <h1 className="text-xl font-bold text-white">🚀 ChatVerse</h1>
          <p className="text-blue-100 text-sm">Welcome, {user.username}!</p>
          <div className="text-xs text-blue-200 mt-1">
            Status: <span className={connectionStatus === 'connected' ? 'text-green-200' : 'text-red-200'}>
              {connectionStatus}
            </span>
          </div>
        </div>

        {/* Navigation */}
        <div className="flex border-b border-gray-200">
          <button
            onClick={() => setView('rooms')}
            className={`flex-1 py-3 px-4 text-sm font-medium ${
              view === 'rooms' 
                ? 'bg-blue-50 text-blue-600 border-b-2 border-blue-600' 
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Rooms ({rooms.length})
          </button>
          <button
            onClick={() => setView('private')}
            className={`flex-1 py-3 px-4 text-sm font-medium ${
              view === 'private' 
                ? 'bg-blue-50 text-blue-600 border-b-2 border-blue-600' 
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Private ({privateChats.size})
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto">
          {view === 'rooms' ? (
            <div>
              {/* Create Room Button */}
              <div className="p-4">
                <button
                  onClick={() => setShowCreateRoom(!showCreateRoom)}
                  disabled={connectionStatus !== 'connected'}
                  className="w-full py-2 px-4 bg-green-500 text-white rounded-lg hover:bg-green-600 transition-colors duration-200 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  + Create Room
                </button>
              </div>

              {/* Create Room Form */}
              {showCreateRoom && (
                <div className="p-4 bg-gray-50 border-b border-gray-200">
                  <input
                    type="text"
                    placeholder="Room name"
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    className="w-full p-2 border border-gray-300 rounded-lg mb-2 text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Description (optional)"
                    value={newRoomDesc}
                    onChange={(e) => setNewRoomDesc(e.target.value)}
                    className="w-full p-2 border border-gray-300 rounded-lg mb-2 text-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={createRoom}
                      className="flex-1 py-1 px-3 bg-blue-500 text-white rounded text-sm hover:bg-blue-600"
                    >
                      Create
                    </button>
                    <button
                      onClick={() => setShowCreateRoom(false)}
                      className="flex-1 py-1 px-3 bg-gray-400 text-white rounded text-sm hover:bg-gray-500"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Rooms List */}
              <div className="p-4">
                <h3 className="font-medium text-gray-700 mb-3">Available Rooms</h3>
                {rooms.length === 0 ? (
                  <p className="text-gray-500 text-sm">No rooms available. Create one!</p>
                ) : (
                  rooms.map(room => (
                    <div
                      key={room.id}
                      onClick={() => joinRoom(room)}
                      className={`p-3 rounded-lg mb-2 cursor-pointer transition-colors duration-200 ${
                        currentRoom?.id === room.id 
                          ? 'bg-blue-100 border border-blue-200' 
                          : 'bg-gray-50 hover:bg-gray-100'
                      }`}
                    >
                      <div className="font-medium text-gray-800"># {room.name}</div>
                      {room.description && (
                        <div className="text-sm text-gray-600 mt-1">{room.description}</div>
                      )}
                      <div className="text-xs text-gray-500 mt-1">
                        {room.members?.length || 0} members • by {room.creator}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div>
              {/* Online Users */}
              <div className="p-4">
                <h3 className="font-medium text-gray-700 mb-3">Online Users</h3>
                {activeUsers.filter(u => u.id !== userIdRef.current).map(activeUser => (
                  <div
                    key={activeUser.id}
                    onClick={() => startPrivateChat(activeUser)}
                    className="flex items-center p-2 rounded-lg hover:bg-gray-100 cursor-pointer transition-colors duration-200"
                  >
                    <span className="text-lg mr-3">{activeUser.avatar}</span>
                    <div>
                      <div className="font-medium text-gray-800">{activeUser.username}</div>
                      <div className="text-xs text-green-500">Online</div>
                    </div>
                  </div>
                ))}
                {activeUsers.filter(u => u.id !== userIdRef.current).length === 0 && (
                  <p className="text-gray-500 text-sm">No other users online</p>
                )}
              </div>

              {/* Active Private Chats */}
              {privateChats.size > 0 && (
                <div className="p-4 border-t border-gray-200">
                  <h3 className="font-medium text-gray-700 mb-3">Private Chats</h3>
                  {Array.from(privateChats.entries()).map(([chatId, chat]) => (
                    <div
                      key={chatId}
                      onClick={() => switchToPrivateChat(chatId)}
                      className={`p-3 rounded-lg mb-2 cursor-pointer transition-colors duration-200 ${
                        currentPrivateChat === chatId 
                          ? 'bg-blue-100 border border-blue-200' 
                          : 'bg-gray-50 hover:bg-gray-100'
                      }`}
                    >
                      <div className="flex items-center">
                        <span className="text-lg mr-3">{chat.participant?.avatar}</span>
                        <div>
                          <div className="font-medium text-gray-800">{chat.participant?.username}</div>
                          <div className="text-xs text-gray-500">
                            {chat.messages.length} messages
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col">
        {/* Chat Header */}
        <div className="p-4 border-b border-gray-200 bg-white">
          {currentRoom ? (
            <div>
              <h2 className="text-lg font-semibold text-gray-800"># {currentRoom.name}</h2>
              <p className="text-sm text-gray-600">
                {currentRoom.description} • {currentRoom.members?.length || 0} members
              </p>
            </div>
          ) : currentPrivateChat ? (
            <div>
              <h2 className="text-lg font-semibold text-gray-800">
                💬 {privateChats.get(currentPrivateChat)?.participant?.username}
              </h2>
              <p className="text-sm text-gray-600">Private conversation</p>
            </div>
          ) : (
            <div>
              <h2 className="text-lg font-semibold text-gray-800">Welcome to ChatVerse!</h2>
              <p className="text-sm text-gray-600">Select a room or start a private chat</p>
            </div>
          )}
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto p-4 bg-gray-50">
          {connectionStatus !== 'connected' && (
            <div className="text-center py-4">
              <div className="bg-yellow-100 border border-yellow-300 rounded-lg p-3 text-yellow-800 text-sm">
                {connectionStatus === 'disconnected' ? 'Connecting to server...' : 'Connection error. Retrying...'}
              </div>
            </div>
          )}
          
          {messages.map((message) => (
            <div
              key={message.id}
              className={`mb-4 ${
                message.sender.id === userIdRef.current ? 'text-right' : 'text-left'
              }`}
            >
              <div
                className={`inline-block max-w-xs lg:max-w-md px-4 py-2 rounded-lg ${
                  message.sender.id === userIdRef.current
                    ? 'bg-blue-500 text-white'
                    : 'bg-white text-gray-800 border border-gray-200'
                }`}
              >
                {message.sender.id !== userIdRef.current && (
                  <div className="text-xs font-semibold mb-1 text-gray-600">
                    {message.sender.username}
                  </div>
                )}
                <div className="text-sm">{message.text}</div>
                <div
                  className={`text-xs mt-1 ${
                    message.sender.id === userIdRef.current
                      ? 'text-blue-100'
                      : 'text-gray-500'
                  }`}
                >
                  {formatTime(message.timestamp)}
                </div>
              </div>
            </div>
          ))}
          
          {/* Typing Indicator */}
          {typingUsers.size > 0 && (
            <div className="text-sm text-gray-500 italic mb-4">
              {Array.from(typingUsers).map(userId => {
                const user = activeUsers.find(u => u.id === userId);
                return user?.username;
              }).filter(Boolean).join(', ')} {typingUsers.size === 1 ? 'is' : 'are'} typing...
            </div>
          )}
          
          <div ref={messagesEndRef} />
        </div>

        {/* Message Input */}
        {(currentRoom || currentPrivateChat) && (
          <div className="p-4 border-t border-gray-200 bg-white">
            <div className="flex gap-2">
              <input
                type="text"
                value={messageInput}
                onChange={(e) => {
                  setMessageInput(e.target.value);
                  handleTyping();
                }}
                onKeyPress={(e) => e.key === 'Enter' && sendChatMessage()}
                placeholder="Type a message..."
                disabled={connectionStatus !== 'connected'}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:opacity-50"
              />
              <button
                onClick={sendChatMessage}
                disabled={connectionStatus !== 'connected' || !messageInput.trim()}
                className="px-6 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-400 transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Send
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ChatVerse;