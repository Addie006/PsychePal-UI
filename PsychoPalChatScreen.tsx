"use client"

import React, { useState, useEffect, useCallback, useMemo } from "react"
import { Send, Mic, Video, Settings, ArrowLeft, Phone, PhoneOff, User, LogOut } from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"

// TypeScript interfaces for Next.js
interface Message {
  id: string
  text: string
  sender: "user" | "ai"
  timestamp: Date
  seen?: boolean
}

interface PsychoPalChatScreenProps {
  userId: string
  sessionId?: string
  onOpenSettings?: () => void
  onSendMessage?: (text: string) => Promise<void>
  onBack?: () => void
  logout?: () => void
}

type EmotionState = "neutral" | "happy" | "sad"

// Settings types, defaults, and storage key
type SettingsState = {
  account: { displayName: string; email: string; password: string }
  appearance: { theme: "system" | "light" | "dark"; density: "comfortable" | "compact" }
  behavior: { responseStyle: "supportive" | "direct" | "balanced"; autoSave: boolean }
  dataControls: { dataRetention: "1year" | "6months" | "3months" | "1month"; analytics: boolean }
  personality: { type: "female" | "male"; maleName: string; femaleName: string }
}

const SETTINGS_STORAGE_KEY = "psychopal:settings"

const defaultSettings: SettingsState = {
  account: {
    displayName: "",
    email: "",
    password: "",
  },
  appearance: {
    theme: "system",
    density: "comfortable",
  },
  behavior: {
    responseStyle: "balanced",
    autoSave: true,
  },
  dataControls: {
    dataRetention: "1year",
    analytics: true,
  },
  personality: {
    type: "female",
    maleName: "Alex",
    femaleName: "Emma",
  },
}

// Helper Components (Next.js compatible)
const Avatar: React.FC<{
  emotion: EmotionState
  size?: "small" | "medium" | "large"
}> = ({ emotion = "neutral", size = "medium" }) => {
  const sizeClasses = {
    small: "w-8 h-8",
    medium: "w-10 h-10",
    large: "w-12 h-12",
  }

  const emotionEmojis = {
    neutral: "🤖",
    happy: "😊",
    sad: "😔",
  }

  return (
    <div
      className={`${sizeClasses[size]} rounded-full bg-gradient-to-br from-primary to-secondary border-2 border-border flex items-center justify-center text-primary-foreground font-medium relative shadow-sm`}
    >
      <span className="text-sm">{emotionEmojis[emotion]}</span>
      <div
        className={`absolute -bottom-1 -right-1 w-3 h-3 rounded-full ${emotion === "happy" ? "bg-accent" : emotion === "sad" ? "bg-destructive" : "bg-muted-foreground"}`}
      />
    </div>
  )
}

const TypingIndicator: React.FC = () => {
  return (
    <div className="flex items-center space-x-1 p-4 bg-card rounded-2xl max-w-20 shadow-sm">
      <div className="flex space-x-1">
        <div className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
        <div className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
        <div className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
      </div>
    </div>
  )
}

const MessageBubble: React.FC<{ message: Message; showAvatar?: boolean }> = React.memo(
  ({ message, showAvatar = false }) => {
    const isUser = message.sender === "user"

    return (
      <div className={`flex ${isUser ? "justify-end" : "justify-start"} mb-6`}>
        {!isUser && showAvatar && (
          <div className="mr-3">
            <Avatar emotion="neutral" size="small" />
          </div>
        )}
        <div
          className={`max-w-xs lg:max-w-md px-4 py-3 rounded-2xl shadow-sm ${
            isUser
              ? "bg-primary text-primary-foreground rounded-br-md"
              : "bg-card text-card-foreground rounded-bl-md border border-border"
          }`}
        >
          <p className="text-sm leading-relaxed">{message.text}</p>
          <div
            className={`text-xs mt-2 ${isUser ? "text-primary-foreground/70" : "text-muted-foreground"} flex items-center justify-end`}
          >
            <span>{message.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
            {isUser && message.seen && <span className="ml-1">✓✓</span>}
          </div>
        </div>
      </div>
    )
  },
)

MessageBubble.displayName = "MessageBubble"

const VideoCallModal: React.FC<{ isActive: boolean; onHangup: () => void }> = ({ isActive, onHangup }) => {
  if (!isActive) return null

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white dark:bg-gray-900 rounded-lg p-6 w-80 h-60">
        <div className="bg-gray-200 dark:bg-gray-700 rounded-lg h-40 flex items-center justify-center mb-4">
          <span className="text-gray-500">Video Call Preview</span>
        </div>
        <div className="flex justify-center">
          <button
            onClick={onHangup}
            className="bg-red-500 hover:bg-red-600 text-white px-6 py-2 rounded-full flex items-center space-x-2"
          >
            <span>Hang Up</span>
          </button>
        </div>
      </div>
    </div>
  )
}

// Main Component
const PsychoPalChatScreen: React.FC<PsychoPalChatScreenProps> = ({
  userId,
  sessionId,
  onOpenSettings,
  onSendMessage,
  onBack,
  logout,
}) => {
  // State management
  const [messages, setMessages] = useState<Message[]>([])
  const [inputText, setInputText] = useState("")
  const [isRecording, setIsRecording] = useState(false)
  const [isVideoCallActive, setIsVideoCallActive] = useState(false)
  const [isTyping, setIsTyping] = useState(false)
  const [currentEmotion, setCurrentEmotion] = useState<EmotionState>("neutral")
  const [loading, setLoading] = useState(false)
  const [isVoiceTalkActive, setIsVoiceTalkActive] = useState(false)
  const [showUserProfile, setShowUserProfile] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [settingsTab, setSettingsTab] = useState<
    "account" | "appearance" | "behavior" | "dataControls" | "personality"
  >("account")
  const [settings, setSettings] = useState<SettingsState>(defaultSettings)
  const [settingsDraft, setSettingsDraft] = useState<SettingsState>(defaultSettings)
  const { user } = useAuth()
  const [personalitySettings, setPersonalitySettings] = useState({
    selectedType: "female" as "male" | "female",
    names: {
      female: "Sarah",
      male: "Alex",
    },
  })

  // State for sign-out confirmation dialog
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false)

  useEffect(() => {
    if (typeof document === "undefined") return

    const root = document.documentElement
    const themePref = showSettings ? settingsDraft.appearance.theme : settings.appearance.theme

    const applyTheme = () => {
      if (themePref === "light") {
        root.classList.remove("dark")
        root.style.colorScheme = "light"
      } else if (themePref === "dark") {
        root.classList.add("dark")
        root.style.colorScheme = "dark"
      } else {
        // System theme
        const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches
        root.classList.toggle("dark", prefersDark)
        root.style.colorScheme = prefersDark ? "dark" : "light"
      }
    }

    applyTheme()

    // Listen for system changes only when in "system" mode
    if (themePref === "system") {
      const mql = window.matchMedia("(prefers-color-scheme: dark)")
      const handleChange = () => applyTheme()
      mql.addEventListener("change", handleChange)
      return () => mql.removeEventListener("change", handleChange)
    }
  }, [showSettings, settings.appearance.theme, settingsDraft.appearance.theme])

  useEffect(() => {
    if (typeof document === "undefined") return

    const root = document.documentElement
    const densityPref = showSettings ? settingsDraft.appearance.density : settings.appearance.density

    // Remove existing density classes
    root.classList.remove("density-compact", "density-comfortable")

    // Add new density class
    if (densityPref === "compact") {
      root.classList.add("density-compact")
    } else {
      root.classList.add("density-comfortable")
    }
  }, [showSettings, settings.appearance.density, settingsDraft.appearance.density])

  // Save settings to localStorage whenever they change
  useEffect(() => {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
  }, [settings])

  // Load settings from localStorage on mount (with safe merging of defaults)
  useEffect(() => {
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem(SETTINGS_STORAGE_KEY) : null
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SettingsState>
        const merged: SettingsState = {
          account: { ...defaultSettings.account, ...(parsed.account || {}) },
          appearance: { ...defaultSettings.appearance, ...(parsed.appearance || {}) },
          behavior: { ...defaultSettings.behavior, ...(parsed.behavior || {}) },
          dataControls: { ...defaultSettings.dataControls, ...(parsed.dataControls || {}) },
          personality: { ...defaultSettings.personality, ...(parsed.personality || {}) },
        }
        setSettings(merged)
        setSettingsDraft(merged)
      }
    } catch (e) {
      console.warn("[v0] Failed to load settings from localStorage:", e)
    }
  }, [])

  // Mock data for demonstration
  const mockMessages: Message[] = useMemo(
    () => [
      {
        id: "1",
        text: "Hello! I'm PsychoPal, your AI companion. How are you feeling today?",
        sender: "ai",
        timestamp: new Date(Date.now() - 300000),
        seen: true,
      },
      {
        id: "2",
        text: "Hi! I'm doing okay, just feeling a bit stressed about work.",
        sender: "user",
        timestamp: new Date(Date.now() - 240000),
        seen: true,
      },
      {
        id: "3",
        text: "I understand that work stress can be overwhelming. Would you like to try a quick grounding exercise to help you feel more centered?",
        sender: "ai",
        timestamp: new Date(Date.now() - 180000),
        seen: true,
      },
    ],
    [],
  )

  // Initialize mock data
  useEffect(() => {
    setMessages(mockMessages)
    if (user) {
      setSettings((prev) => ({
        ...prev,
        account: {
          ...prev.account,
          displayName: user.displayName || "",
          email: user.email || "",
        },
      }))
      setSettingsDraft((prev) => ({
        ...prev,
        account: {
          ...prev.account,
          displayName: user.displayName || "",
          email: user.email || "",
        },
      }))
    }
  }, [mockMessages, user])

  // TODO: Backend integration placeholders
  const sendMessageToBackend = useCallback(
    async (text: string) => {
      // TODO: Replace with actual WebSocket/HTTP call
      // Example: await fetch('/api/chat', { method: 'POST', body: JSON.stringify({ text, userId, sessionId }) })
      console.log("Sending message to backend:", text)
    },
    [userId, sessionId],
  )

  const analyzeVoiceEmotion = useCallback(async (audioBlob: Blob) => {
    // TODO: Integrate with emotion analysis API
    // Example: const emotion = await fetch('/api/analyze-voice', { method: 'POST', body: audioBlob })
    console.log("Analyzing voice emotion:", audioBlob)
    setCurrentEmotion("happy") // Mock response
  }, [])

  const analyzeFaceEmotion = useCallback(async (imageFrame: string) => {
    // TODO: Integrate with computer vision API for emotion detection
    console.log("Analyzing face emotion:", imageFrame)
    setCurrentEmotion("neutral") // Mock response
  }, [])

  // Voice recording functions
  const startAudioRecording = useCallback(async () => {
    // TODO: Use Web Audio API or MediaRecorder for browser-based recording
    // Example: navigator.mediaDevices.getUserMedia({ audio: true })
    console.log("Starting audio recording...")
    setIsRecording(true)
  }, [])

  const stopAudioRecording = useCallback(async () => {
    // TODO: Stop recording and process audio
    console.log("Stopping audio recording...")
    setIsRecording(false)
  }, [])

  // Video call functions
  const initVideoCall = useCallback(async () => {
    // TODO: Initialize WebRTC connection
    // Example: Use WebRTC APIs or libraries like simple-peer
    console.log("Initializing video call...")
    setIsVideoCallActive(true)
  }, [])

  const hangupVideoCall = useCallback(() => {
    // TODO: Close WebRTC connection
    console.log("Hanging up video call...")
    setIsVideoCallActive(false)
  }, [])

  // Voice talk functions
  const startVoiceTalk = useCallback(async () => {
    // TODO: Initialize continuous voice conversation with selected personality
    const currentPersonality = {
      type: personalitySettings.selectedType,
      name: personalitySettings.names[personalitySettings.selectedType],
    }
    console.log("Starting voice talk with personality:", currentPersonality)
    setIsVoiceTalkActive(true)
  }, [personalitySettings])

  const stopVoiceTalk = useCallback(() => {
    // TODO: Stop continuous voice conversation
    console.log("Stopping voice talk...")
    setIsVoiceTalkActive(false)
  }, [])

  const handleVoiceTalkToggle = useCallback(async () => {
    if (isVoiceTalkActive) {
      stopVoiceTalk()
    } else {
      await startVoiceTalk()
    }
  }, [isVoiceTalkActive, startVoiceTalk, stopVoiceTalk])

  // Message handling
  const handleSendMessage = useCallback(async () => {
    if (!inputText.trim()) return

    const newMessage: Message = {
      id: Date.now().toString(),
      text: inputText,
      sender: "user",
      timestamp: new Date(),
      seen: false,
    }

    setMessages((prev) => [...prev, newMessage])
    setInputText("")
    setLoading(true)

    try {
      if (onSendMessage) {
        await onSendMessage(inputText)
      } else {
        await sendMessageToBackend(inputText)
      }

      // Simulate AI typing and response
      setIsTyping(true)
      setTimeout(() => {
        const aiResponse: Message = {
          id: (Date.now() + 1).toString(),
          text: "Thank you for sharing that with me. I'm here to help you work through these feelings.",
          sender: "ai",
          timestamp: new Date(),
          seen: true,
        }
        setMessages((prev) => [...prev, aiResponse])
        setIsTyping(false)
        setLoading(false)
      }, 2000)
    } catch (error) {
      console.error("Error sending message:", error)
      setLoading(false)
    }
  }, [inputText, onSendMessage, sendMessageToBackend])

  // Quick actions
  const onQuickAction = useCallback((actionName: string) => {
    // TODO: Implement quick actions like grounding exercises
    console.log("Quick action triggered:", actionName)
    const actionMessage: Message = {
      id: Date.now().toString(),
      text: `Let's start a ${actionName}. Take a deep breath and focus on your surroundings...`,
      sender: "ai",
      timestamp: new Date(),
      seen: true,
    }
    setMessages((prev) => [...prev, actionMessage])
  }, [])

  // Voice recording toggle
  const handleVoiceToggle = useCallback(async () => {
    if (isRecording) {
      await stopAudioRecording()
    } else {
      await startAudioRecording()
    }
  }, [isRecording, startAudioRecording, stopAudioRecording])

  // Unified settings open handler and immediate UI reflection for theme/density
  const handleOpenSettings = () => {
    // prepare a fresh draft from current settings (deep clone to prevent reference sharing)
    const draft = JSON.parse(JSON.stringify(settings)) as SettingsState
    setSettingsDraft(draft)
    setSettingsTab("account")
    setShowSettings(true)

    if (onOpenSettings) {
      try {
        onOpenSettings()
      } catch (e) {
        console.warn("[v0] onOpenSettings handler threw:", e)
      }
    }
  }

  // Sign-out handler with confirmation
  const handleSignOut = () => {
    setShowSignOutConfirm(false)
    setShowSettings(false)
    if (logout) {
      logout()
    }
    // Reset to default state after sign out
    setSettings(defaultSettings)
  }

  return (
    <div
      className={`flex flex-col h-screen bg-background text-foreground transition-all duration-200 ${
        (showSettings ? settingsDraft.appearance.density : settings.appearance.density) === "compact"
          ? "text-sm [&_button]:text-sm [&_input]:text-sm [&_textarea]:text-sm [&_.p-4]:p-3 [&_.p-6]:p-4 [&_.space-x-4]:space-x-3 [&_.space-y-4]:space-y-3"
          : ""
      }`}
      style={{
        fontSize: `calc(1rem * var(--density-scale, 1))`,
      }}
    >
      <header
        className={`flex items-center justify-between border-b border-border bg-background/80 backdrop-blur-sm transition-all duration-200 ${
          (showSettings ? settingsDraft.appearance.density : settings.appearance.density) === "compact"
            ? "p-3 sm:p-4"
            : "p-4 sm:p-6"
        }`}
      >
        <div className="flex items-center space-x-3 sm:space-x-4 min-w-0 flex-1">
          {onBack && (
            <button
              onClick={onBack}
              className="p-2 hover:bg-muted rounded-full flex-shrink-0 transition-colors"
              aria-label="Go back"
            >
              <ArrowLeft className="w-5 h-5 text-muted-foreground" />
            </button>
          )}
          <Avatar emotion={currentEmotion} size="medium" />
          <div className="min-w-0 flex-1">
            <h1 className="text-lg sm:text-xl font-semibold text-foreground truncate">
              {personalitySettings.names[personalitySettings.selectedType]}
            </h1>
            <p className="text-sm text-muted-foreground truncate">
              {personalitySettings.selectedType === "female"
                ? "👩 Empathetic & Nurturing"
                : "👨 Analytical & Supportive"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* User profile button */}
          {user && (
            <button
              onClick={() => setShowUserProfile(true)}
              className="p-2 hover:bg-muted rounded-full transition-colors"
              aria-label="User profile"
            >
              <User className="w-5 h-5 text-muted-foreground" />
            </button>
          )}
          {/* Main settings button */}
          <button
            onClick={handleOpenSettings}
            className="p-2 hover:bg-muted rounded-full transition-colors"
            aria-label="Open settings"
          >
            <Settings className="w-5 h-5 text-muted-foreground" />
          </button>
          {/* Sign-out button */}
          {user && (
            <button
              onClick={() => setShowSignOutConfirm(true)}
              className="p-2 hover:bg-destructive rounded-full transition-colors"
              aria-label="Sign out"
            >
              <LogOut className="w-5 h-5 text-destructive-foreground" />
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
        {messages.map((message, index) => (
          <MessageBubble
            key={message.id}
            message={message}
            showAvatar={index === 0 || messages[index - 1]?.sender !== message.sender}
          />
        ))}
        {isTyping && (
          <div className="flex justify-start">
            <TypingIndicator />
          </div>
        )}
      </div>

      <div
        className={`border-t border-border bg-background/80 backdrop-blur-sm transition-all duration-200 ${
          (showSettings ? settingsDraft.appearance.density : settings.appearance.density) === "compact"
            ? "p-3 sm:p-4"
            : "p-4 sm:p-6"
        }`}
      >
        <div
          className={`flex items-end mb-4 transition-all duration-200 ${
            (showSettings ? settingsDraft.appearance.density : settings.appearance.density) === "compact"
              ? "space-x-2"
              : "space-x-3"
          }`}
        >
          <div className="flex-1 relative">
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Type a message..."
              className="w-full p-4 pr-12 border border-border rounded-xl resize-none bg-input text-foreground focus:outline-none focus:ring-2 focus:ring-ring text-sm leading-relaxed shadow-sm"
              rows={1}
              style={{ minHeight: "48px", maxHeight: "120px" }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault()
                  handleSendMessage()
                }
              }}
            />
            <button
              onClick={handleSendMessage}
              disabled={!inputText.trim() || loading}
              className="absolute right-2 bottom-2 p-2.5 bg-primary hover:bg-primary/90 disabled:bg-muted text-primary-foreground rounded-full transition-colors shadow-sm leading-7 my-[7px]"
              aria-label="Send message"
            >
              <Send className="w-4 h-4 text-cyan-600" />
            </button>
          </div>
        </div>

        <div
          className={`flex justify-center items-center overflow-x-auto pb-1 transition-all duration-200 ${
            (showSettings ? settingsDraft.appearance.density : settings.appearance.density) === "compact"
              ? "space-x-2"
              : "space-x-3"
          }`}
        >
          <button
            onClick={handleVoiceToggle}
            className={`rounded-full transition-all flex-shrink-0 shadow-sm ${
              (showSettings ? settingsDraft.appearance.density : settings.appearance.density) === "compact"
                ? "p-2.5"
                : "p-3"
            } ${
              isRecording
                ? "bg-destructive hover:bg-destructive/90 text-destructive-foreground animate-pulse"
                : "bg-muted hover:bg-muted/80 text-muted-foreground"
            }`}
            aria-label={isRecording ? "Stop recording" : "Start voice recording"}
          >
            <Mic
              className={`${
                (showSettings ? settingsDraft.appearance.density : settings.appearance.density) === "compact"
                  ? "w-4 h-4"
                  : "w-5 h-5"
              }`}
            />
            {isRecording && (
              <div className="absolute top-1 right-1 w-2 h-2 bg-destructive-foreground rounded-full animate-ping" />
            )}
          </button>

          {/* Voice talk button */}
          <button
            onClick={handleVoiceTalkToggle}
            className={`rounded-full transition-all relative flex-shrink-0 shadow-sm ${
              (showSettings ? settingsDraft.appearance.density : settings.appearance.density) === "compact"
                ? "p-2.5"
                : "p-3"
            } ${
              isVoiceTalkActive
                ? "bg-accent hover:bg-accent/90 text-accent-foreground"
                : "bg-muted hover:bg-muted/80 text-muted-foreground"
            }`}
            aria-label={isVoiceTalkActive ? "End voice talk" : "Start voice talk"}
          >
            {isVoiceTalkActive ? (
              <PhoneOff
                className={`${
                  (showSettings ? settingsDraft.appearance.density : settings.appearance.density) === "compact"
                    ? "w-4 h-4"
                    : "w-5 h-5"
                }`}
              />
            ) : (
              <Phone
                className={`${
                  (showSettings ? settingsDraft.appearance.density : settings.appearance.density) === "compact"
                    ? "w-4 h-4"
                    : "w-5 h-5"
                }`}
              />
            )}
            {isVoiceTalkActive && (
              <div className="absolute -top-1 -right-1 w-3 h-3 bg-accent rounded-full animate-pulse" />
            )}
          </button>

          <button
            onClick={initVideoCall}
            className={`bg-muted hover:bg-muted/80 text-muted-foreground rounded-full transition-all flex-shrink-0 shadow-sm ${
              (showSettings ? settingsDraft.appearance.density : settings.appearance.density) === "compact"
                ? "p-2.5"
                : "p-3"
            }`}
            aria-label="Start video call"
          >
            <Video
              className={`${
                (showSettings ? settingsDraft.appearance.density : settings.appearance.density) === "compact"
                  ? "w-4 h-4"
                  : "w-5 h-5"
              }`}
            />
          </button>

          <button
            onClick={() => onQuickAction("grounding exercise")}
            className={`bg-secondary hover:bg-secondary/90 text-secondary-foreground rounded-full font-medium transition-all flex-shrink-0 shadow-sm ${
              (showSettings ? settingsDraft.appearance.density : settings.appearance.density) === "compact"
                ? "px-3 py-2 text-xs"
                : "px-4 py-2.5 text-sm"
            }`}
            aria-label="Start grounding exercise"
          >
            <span className="hidden xs:inline">Grounding</span>
            <span className="xs:hidden">Ground</span>
          </button>
        </div>
      </div>

      {/* Video Call Modal */}
      <VideoCallModal isActive={isVideoCallActive} onHangup={hangupVideoCall} />

      {/* Main Settings Modal */}
      {showSettings && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-popover rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl border border-border">
            <div className="sticky top-0 z-10 bg-popover/95 backdrop-blur border-b border-border px-6 py-4 flex items-center justify-between">
              <h3 className="text-xl font-semibold text-popover-foreground">Settings</h3>
              <button
                onClick={() => {
                  setSettingsDraft(settings)
                  setShowSettings(false)
                }}
                className="px-6 py-2.5 rounded-xl hover:bg-muted text-muted-foreground transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  try {
                    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settingsDraft))
                  } catch (e) {
                    console.warn("[v0] Failed to save settings:", e)
                  }
                  setSettings(settingsDraft)
                  setShowSettings(false)
                }}
                className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground transition-colors shadow-sm"
              >
                Save
              </button>
            </div>

            {/* Tabs */}
            <div className="px-6 pt-4">
              <div className="flex flex-wrap gap-2">
                {[
                  { key: "account", label: "Account" },
                  { key: "appearance", label: "Appearance" },
                  { key: "behavior", label: "Behavior" },
                  { key: "dataControls", label: "Data Controls" },
                  { key: "personality", label: "Personality" },
                ].map((t) => (
                  <button
                    key={t.key}
                    onClick={() => setSettingsTab(t.key as typeof settingsTab)}
                    className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                      settingsTab === (t.key as typeof settingsTab)
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "bg-muted text-muted-foreground hover:bg-muted/80"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Panels */}
            <div className="px-6 py-6 space-y-8">
              {/* Account */}
              {settingsTab === "account" && (
                <div className="space-y-6">
                  <div>
                    <label className="block text-sm font-medium text-popover-foreground mb-2">Display Name</label>
                    <input
                      type="text"
                      value={settingsDraft.account.displayName}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          account: { ...prev.account, displayName: e.target.value },
                        }))
                      }
                      className="w-full p-3 border border-border rounded-xl bg-input text-foreground focus:outline-none focus:ring-2 focus:ring-ring shadow-sm"
                      placeholder="Your name"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-popover-foreground mb-2">Email</label>
                      <input
                        type="email"
                        value={settingsDraft.account.email}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({ ...prev, account: { ...prev.account, email: e.target.value } }))
                        }
                        className="w-full p-3 border border-border rounded-xl bg-input text-foreground focus:outline-none focus:ring-2 focus:ring-ring shadow-sm"
                        placeholder="you@example.com"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-popover-foreground mb-2">Password</label>
                      <input
                        type="password"
                        value={settingsDraft.account.password}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            account: { ...prev.account, password: e.target.value },
                          }))
                        }
                        className="w-full p-3 border border-border rounded-xl bg-input text-foreground focus:outline-none focus:ring-2 focus:ring-ring shadow-sm"
                        placeholder="••••••••"
                      />
                    </div>
                  </div>

                  {/* Sign-out button below password field */}
                  <div className="pt-4 border-t border-border">
                    <button
                      onClick={() => setShowSignOutConfirm(true)}
                      className="w-full p-3 hover:bg-destructive/90 rounded-xl font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-ring text-black bg-slate-200"
                    >
                      Sign Out
                    </button>
                  </div>

                  <p className="text-sm text-muted-foreground">
                    Changes are local for now. Connect your backend to persist updates securely.
                  </p>
                </div>
              )}

              {/* Appearance */}
              {settingsTab === "appearance" && (
                <div className="space-y-6">
                  <div>
                    <div className="text-sm font-medium text-popover-foreground mb-3">Theme</div>
                    <div className="grid grid-cols-3 gap-3">
                      {["system", "light", "dark"].map((theme) => (
                        <button
                          key={theme}
                          onClick={() =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              appearance: { ...prev.appearance, theme: theme as "system" | "light" | "dark" },
                            }))
                          }
                          className={`p-4 rounded-xl border-2 transition-colors ${
                            settingsDraft.appearance.theme === theme
                              ? "border-primary bg-primary/10"
                              : "border-border hover:border-border/80"
                          }`}
                        >
                          <div className="text-sm font-medium capitalize">{theme}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-sm font-medium text-popover-foreground mb-3">Density</div>
                    <div className="grid grid-cols-2 gap-3">
                      {(["comfortable", "compact"] as const).map((d) => (
                        <button
                          key={d}
                          onClick={() =>
                            setSettingsDraft((prev) => ({ ...prev, appearance: { ...prev.appearance, density: d } }))
                          }
                          className={`p-4 rounded-xl border-2 transition-colors ${
                            settingsDraft.appearance.density === d
                              ? "border-primary bg-primary/10"
                              : "border-border hover:border-border/80"
                          }`}
                        >
                          <div className="text-sm font-medium capitalize">{d}</div>
                        </button>
                      ))}
                    </div>
                    <p className="text-sm text-muted-foreground mt-2">
                      Compact mode reduces padding for tighter layouts on small screens.
                    </p>
                  </div>
                </div>
              )}

              {/* Personality */}
              {settingsTab === "personality" && (
                <div className="space-y-6">
                  <div>
                    <div className="text-sm font-medium text-popover-foreground mb-3">Personality Type</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <button
                        onClick={() => setPersonalitySettings((prev) => ({ ...prev, selectedType: "female" }))}
                        className={`p-4 rounded-xl border-2 transition-colors ${
                          personalitySettings.selectedType === "female"
                            ? "border-primary bg-primary/10"
                            : "border-border hover:border-border/80"
                        }`}
                      >
                        <div className="text-sm font-medium">👩 Female</div>
                        <div className="text-xs text-muted-foreground mt-1">Empathetic & Nurturing</div>
                      </button>
                      <button
                        onClick={() => setPersonalitySettings((prev) => ({ ...prev, selectedType: "male" }))}
                        className={`p-4 rounded-xl border-2 transition-colors ${
                          personalitySettings.selectedType === "male"
                            ? "border-primary bg-primary/10"
                            : "border-border hover:border-border/80"
                        }`}
                      >
                        <div className="text-sm font-medium">👨 Male</div>
                        <div className="text-xs text-muted-foreground mt-1">Analytical & Supportive</div>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-popover-foreground mb-2">Personality Name</label>
                    <input
                      type="text"
                      value={personalitySettings.names[personalitySettings.selectedType]}
                      onChange={(e) =>
                        setPersonalitySettings((prev) => ({
                          ...prev,
                          names: {
                            ...prev.names,
                            [prev.selectedType]: e.target.value,
                          },
                        }))
                      }
                      className="w-full p-3 border border-border rounded-xl bg-input text-foreground focus:outline-none focus:ring-2 focus:ring-ring shadow-sm"
                      placeholder="Enter personality name..."
                    />
                    <p className="text-xs text-muted-foreground mt-1">Give your AI companion a personalized name</p>
                  </div>

                  <div className="bg-muted/50 p-4 rounded-xl">
                    <div className="text-sm font-medium text-popover-foreground mb-2">Current Personality:</div>
                    <div className="text-sm text-muted-foreground">
                      {personalitySettings.selectedType === "female" ? "👩" : "👨"}{" "}
                      {personalitySettings.names[personalitySettings.selectedType]}
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {personalitySettings.selectedType === "female"
                        ? "Empathetic & Nurturing"
                        : "Analytical & Supportive"}
                    </div>
                  </div>

                  <div className="bg-primary/10 p-4 rounded-xl">
                    <div className="text-sm font-medium text-popover-foreground mb-2">Saved Personalities:</div>
                    <div className="space-y-1 text-xs">
                      <div className="text-muted-foreground">👩 Female: {personalitySettings.names.female}</div>
                      <div className="text-muted-foreground">👨 Male: {personalitySettings.names.male}</div>
                    </div>
                  </div>
                </div>
              )}

              {/* Behavior */}
              {settingsTab === "behavior" && (
                <div className="space-y-6">
                  <div>
                    <div className="text-sm font-medium text-popover-foreground mb-3">Interaction Style</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {(["supportive", "direct", "balanced"] as const).map((style) => (
                        <button
                          key={style}
                          onClick={() =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              behavior: { ...prev.behavior, responseStyle: style },
                            }))
                          }
                          className={`p-4 rounded-xl border-2 transition-colors ${
                            settingsDraft.behavior.responseStyle === style
                              ? "border-primary bg-primary/10"
                              : "border-border hover:border-border/80"
                          }`}
                        >
                          <div className="text-sm font-medium capitalize">{style}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-sm font-medium text-popover-foreground mb-3">Auto Save</div>
                    <button
                      onClick={() =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          behavior: { ...prev.behavior, autoSave: !prev.behavior.autoSave },
                        }))
                      }
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        settingsDraft.behavior.autoSave ? "bg-primary" : "bg-muted"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          settingsDraft.behavior.autoSave ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              )}

              {/* Data Controls */}
              {settingsTab === "dataControls" && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-medium text-popover-foreground">Share Analytics</div>
                      <div className="text-xs text-muted-foreground">Help improve the service with usage data</div>
                    </div>
                    <button
                      onClick={() =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          dataControls: { ...prev.dataControls, analytics: !prev.dataControls.analytics },
                        }))
                      }
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        settingsDraft.dataControls.analytics ? "bg-primary" : "bg-muted"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          settingsDraft.dataControls.analytics ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  <div>
                    <div className="text-sm font-medium text-popover-foreground mb-3">Data Retention</div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {(["1year", "6months", "3months", "1month"] as const).map((days) => (
                        <button
                          key={days}
                          onClick={() =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              dataControls: { ...prev.dataControls, dataRetention: days },
                            }))
                          }
                          className={`p-3 rounded-xl border-2 transition-colors ${
                            settingsDraft.dataControls.dataRetention === days
                              ? "border-primary bg-primary/10"
                              : "border-border hover:border-border/80"
                          }`}
                        >
                          <div className="text-sm font-medium">{days}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="sticky bottom-0 bg-popover/95 backdrop-blur border-t border-border px-6 py-4 flex flex-col sm:flex-row justify-end gap-3">
              <button
                onClick={() => {
                  setSettingsDraft(settings)
                  setShowSettings(false)
                }}
                className="px-6 py-2.5 rounded-xl hover:bg-muted text-muted-foreground transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  try {
                    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settingsDraft))
                  } catch (e) {
                    console.warn("[v0] Failed to save settings:", e)
                  }
                  setSettings(settingsDraft)
                  setShowSettings(false)
                }}
                className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground transition-colors shadow-sm"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sign-out Confirmation Dialog */}
      {showSignOutConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-popover border border-border rounded-2xl p-6 max-w-sm w-full shadow-xl">
            <h3 className="text-lg font-semibold text-popover-foreground mb-2">Sign Out</h3>
            <p className="text-muted-foreground mb-6">
              Are you sure you want to sign out? Any unsaved changes will be lost.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowSignOutConfirm(false)}
                className="flex-1 p-3 border border-border rounded-xl text-foreground hover:bg-muted transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSignOut}
                className="flex-1 p-3 hover:bg-destructive/90 rounded-xl font-medium transition-colors text-black bg-gray-200"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default PsychoPalChatScreen
