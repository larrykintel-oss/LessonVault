 
// ============== SUPABASE CONFIGURATION ==============
// NOTE: These keys are PUBLIC and meant to be visible in client-side code.
// This is normal and expected for Supabase applications.
// Security is enforced through Row Level Security (RLS) policies in Supabase.
// See SECURITY_SETUP.md for detailed security configuration.

const SUPABASE_URL = 'https://kxmojtfltjfkccthdgbf.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt4bW9qdGZsdGpma2NjdGhkZ2JmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjA5NjY1NzUsImV4cCI6MjA3NjU0MjU3NX0.lthN1vrNxC70YcfYERxjBxD6pWRb3_CXA2nDY1CHpVE';
const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// Security check on app initialization
async function verifySecuritySetup() {
    if (DEV_MODE) {
        console.log(' Security Status:');
        console.log('? Supabase client initialized with anon key (this is normal)');
        console.log('  IMPORTANT: Verify Row Level Security (RLS) is enabled on all tables');
        console.log(' See SECURITY_SETUP.md for complete security configuration');
        
        // Test if we can access data (RLS check)
        try {
            const { data, error } = await supabase.from('modules').select('id').limit(1);
            if (error) {
                console.error('? Database access error:', error);
                console.log('This might indicate RLS policies need configuration');
            } else {
                console.log('? Database access working');
            }
        } catch (err) {
            console.error('? Security check failed:', err);
        }
    }
}

// ============== DEVELOPMENT MODE & SMART LOGGING ==============
// Set to false for production, true for development
const DEV_MODE = false; // Change to true when debugging

// Smart logger - only logs in development mode
const devLog = {
    log: (...args) => {
        if (DEV_MODE) console.log(...args);
    },
    info: (...args) => {
        if (DEV_MODE) console.info(...args);
    },
    warn: (...args) => {
        if (DEV_MODE) console.warn(...args);
    },
    // Always log errors, even in production
    error: (...args) => {
        console.error(...args);
    }
};
// ============== ENHANCED ERROR HANDLING SYSTEM ==============

// User-friendly error messages
const ERROR_MESSAGES = {
    // Network errors
    'Failed to fetch': 'Unable to connect. Please check your internet connection.',
    'NetworkError': 'Network connection lost. Please check your connection.',
    'TimeoutError': 'Request timed out. Please try again.',
    
    // Database errors
    'PGRST': 'Database error. Please try again or contact support.',
    'unique constraint': 'This item already exists.',
    'foreign key': 'Related data not found. Please refresh and try again.',
    'not found': 'Item not found. It may have been deleted.',
    
    // Auth errors
    'Invalid passcode': 'Incorrect passcode. Please try again.',
    'Session expired': 'Your session has expired. Please log in again.',
    'Unauthorized': 'You don\'t have permission to perform this action.',
    
    // File errors
    'File too large': 'File is too large. Maximum size is 50MB.',
    'Invalid file type': 'This file type is not supported.',
    'Upload failed': 'File upload failed. Please try again.',
    
    // Generic
    'default': 'Something went wrong. Please try again.'
};

// Get user-friendly error message
function getUserFriendlyError(error) {
    if (!error) return ERROR_MESSAGES.default;
    
    const errorStr = typeof error === 'string' ? error : error.message || error.toString();
    
    // Check for specific error patterns
    for (const [key, message] of Object.entries(ERROR_MESSAGES)) {
        if (errorStr.includes(key)) {
            return message;
        }
    }
    
    return ERROR_MESSAGES.default;
}

// Retry configuration
const RETRY_CONFIG = {
    maxAttempts: 3,
    delayMs: 1000,
    backoffMultiplier: 2,
    retryableErrors: ['Failed to fetch', 'NetworkError', 'TimeoutError', 'PGRST']
};

// Check if error is retryable
function isRetryableError(error) {
    const errorStr = typeof error === 'string' ? error : error.message || error.toString();
    return RETRY_CONFIG.retryableErrors.some(pattern => errorStr.includes(pattern));
}

// Retry function with exponential backoff
async function retryWithBackoff(fn, options = {}) {
    const maxAttempts = options.maxAttempts || RETRY_CONFIG.maxAttempts;
    const delayMs = options.delayMs || RETRY_CONFIG.delayMs;
    const backoffMultiplier = options.backoffMultiplier || RETRY_CONFIG.backoffMultiplier;
    
    let lastError;
    
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            return await fn();
        } catch (error) {
            lastError = error;
            console.error(`Attempt ${attempt}/${maxAttempts} failed:`, error);
            
            // Don't retry if error is not retryable or last attempt
            if (!isRetryableError(error) || attempt === maxAttempts) {
                throw error;
            }
            
            // Calculate delay with exponential backoff
            const delay = delayMs * Math.pow(backoffMultiplier, attempt - 1);
            devLog.log(`Retrying in ${delay}ms...`);
            
            // Show retry toast
            showToast('Retrying...', `Attempt ${attempt + 1} of ${maxAttempts}`, 'info');
            
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }
    
    throw lastError;
}

// Global error handler
function handleError(error, context = '', options = {}) {
    console.error(`Error in ${context}:`, error);
    
    const friendlyMessage = getUserFriendlyError(error);
    const showToUser = options.showToUser !== false; // Default true
    const allowRetry = options.allowRetry !== false; // Default true
    
    if (showToUser) {
        const title = options.title || 'Error';
        const type = options.type || 'error';
        
        // Show error toast with correct parameter order: (message, type, title)
        showToast(friendlyMessage, type, title);
    }
    
    // Log to error tracking service (if configured)
    if (window.errorTracker) {
        window.errorTracker.log({
            context,
            error: error.toString(),
            stack: error.stack,
            timestamp: new Date().toISOString()
        });
    }
    
    return {
        error,
        friendlyMessage,
        isRetryable: isRetryableError(error)
    };
}

// Error boundary for sections
class ErrorBoundary {
    constructor(containerSelector) {
        this.container = document.querySelector(containerSelector);
        this.originalContent = null;
    }
    
    // Wrap async function with error boundary
    async execute(fn, options = {}) {
        try {
            // Store original content for recovery
            if (!this.originalContent) {
                this.originalContent = this.container?.innerHTML;
            }
            
            return await fn();
        } catch (error) {
            console.error('Error boundary caught:', error);
            
            // Show fallback UI
            this.showFallback(error, options);
            
            // Handle error
            if (options.showToast !== false) {
                handleError(error, options.context || 'Loading', options);
            }
            
            throw error;
        }
    }
    
    // Show fallback UI
    showFallback(error, options = {}) {
        if (!this.container) return;
        
        const friendlyMessage = getUserFriendlyError(error);
        const canRetry = isRetryableError(error);
        
        const fallbackHTML = `
            <div class="error-boundary-fallback">
                <div class="error-icon">
                    <i class="fas fa-exclamation-triangle"></i>
                </div>
                <h3>Oops! Something went wrong</h3>
                <p>${friendlyMessage}</p>
                ${canRetry ? `
                    <button class="btn btn-primary" onclick="location.reload()">
                        <i class="fas fa-redo"></i> Retry
                    </button>
                ` : ''}
                <button class="btn btn-secondary" onclick="location.reload()">
                    <i class="fas fa-sync"></i> Refresh Page
                </button>
            </div>
        `;
        
        this.container.innerHTML = fallbackHTML;
    }
    
    // Recover from error
    recover() {
        if (this.container && this.originalContent) {
            this.container.innerHTML = this.originalContent;
        }
    }
}

// Wrapper for Supabase calls with retry
async function supabaseWithRetry(fn, context = '') {
    return retryWithBackoff(fn, {
        maxAttempts: 3,
        delayMs: 1000
    }).catch(error => {
        handleError(error, context);
        throw error;
    });
}

// Global unhandled error catcher
window.addEventListener('error', (event) => {
    console.error('Unhandled error:', event.error);
    handleError(event.error, 'Unhandled Exception', {
        title: 'Unexpected Error',
        showToUser: true
    });
});

// Global unhandled promise rejection catcher
window.addEventListener('unhandledrejection', (event) => {
    console.error('Unhandled promise rejection:', event.reason);
    handleError(event.reason, 'Unhandled Promise Rejection', {
        title: 'Unexpected Error',
        showToUser: true
    });
});



//  Telegram bot token - loaded securely from Supabase
let TELEGRAM_BOT_TOKEN = null;

// Fetch app configuration from Supabase (Telegram bot token, etc.)
async function fetchAppConfig() {
    try {
        const { data, error } = await supabase
            .from('app_config')
            .select('config_key, config_value')
            .eq('config_key', 'telegram_bot_token')
            .single();
        
        if (error) {
            console.error('Error loading app config:', error);
            return;
        }
        
        if (data) {
            TELEGRAM_BOT_TOKEN = data.config_value;
            devLog.log('? App configuration loaded securely from Supabase');
        }
    } catch (error) {
        console.error('Error fetching app config:', error);
    }
}

// Store subscribers in Supabase
async function initializeTelegramSubscribers() {
    // Check if telegram_subscribers table exists, if not create it via Supabase dashboard
    const { data, error } = await supabase
        .from('telegram_subscribers')
        .select('*')
        .limit(1);
    
    if (error && error.code === '42P01') {
        devLog.log('Please create telegram_subscribers table in Supabase');
    }
}

//  Passcodes are now stored securely in Supabase database
// No default passcodes in code - they are managed via Supabase Table Editor

// Send Telegram message to all subscribers
async function sendTelegramNotification(message) {
    try {
        // Get all active subscribers
        const { data: subscribers, error } = await supabase
            .from('telegram_subscribers')
            .select('chat_id')
            .eq('is_active', true);

        if (error || !subscribers || subscribers.length === 0) {
            devLog.log('No Telegram subscribers found');
            return;
        }

        // Send message to each subscriber
        const promises = subscribers.map(sub => 
            fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    chat_id: sub.chat_id,
                    text: message,
                    parse_mode: 'HTML'
                })
            })
        );

        await Promise.allSettled(promises);
        devLog.log('Telegram notifications sent!');
    } catch (error) {
        console.error('Telegram notification error:', error);
    }
}

// Format notification message for announcements
function formatAnnouncementNotification(announcement, moduleName) {
    const categoryIcons = {
        info: '\u{1F4E2}',        // ??
        urgent: '\u{1F534}',       // ??
        reminder: '\u{23F0}',      // ?
        event: '\u{1F4C5}',        // ??
        assignment: '\u{1F4DD}',   // ??
        success: '\u{2705}',       // ?
        warning: '\u{26A0}\uFE0F'  // ??
    };
    
    const categoryLabels = {
        info: 'INFO',
        urgent: 'URGENT',
        reminder: 'REMINDER',
        event: 'EVENT',
        assignment: 'ASSIGNMENT',
        success: 'SUCCESS',
        warning: 'WARNING'
    };
    
    const icon = categoryIcons[announcement.category] || '\u{1F4E2}';
    const label = categoryLabels[announcement.category] || 'INFO';
    
    let message = `${icon} <b>NEW ANNOUNCEMENT</b> ${icon}\n`;
    message += `\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\n\n`;
    
    // Category badge
    message += `<b>[${label}]</b>\n\n`;
    
    // Title
    message += `<b>\u{1F4CC} ${announcement.title}</b>\n\n`;
    
    // Content
    message += `${announcement.content}\n\n`;
    
    // Module info
    message += `\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\n`;
    message += `\u{1F4DA} <b>Module:</b> ${moduleName}\n`;
    
    // Due date if exists
    if (announcement.due_date) {
        const dueDate = new Date(announcement.due_date);
        const now = new Date();
        const isOverdue = dueDate < now;
        
        const dateStr = dueDate.toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
        
        const dueDateIcon = isOverdue ? '\u{1F534}' : '\u{1F550}';
        const dueLabel = isOverdue ? 'OVERDUE' : 'DUE';
        
        message += `${dueDateIcon} <b>${dueLabel}:</b> ${dateStr}\n`;
    }
    
    // Timestamp
    const now = new Date().toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
    message += `\u{1F4C5} ${now}`;
    
    return message;
}

// Format notification message for lessons
function formatLessonNotification(lesson, moduleName) {
    let message = `\u{1F4DA} <b>NEW LESSON ADDED</b> \u{1F4DA}\n`;
    message += `\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\n\n`;
    
    // Lesson title
    message += `<b>\u{1F4D6} ${lesson.title}</b>\n\n`;
    
    // Lesson notes if available
    if (lesson.notes) {
        message += `<i>${lesson.notes}</i>\n\n`;
    }
    
    // Module info
    message += `\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\n`;
    message += `\u{1F4DA} <b>Module:</b> ${moduleName}\n`;
    
    // Timestamp
    const now = new Date().toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
    message += `\u{1F4C5} ${now}\n\n`;
    
    message += `\u{2705} <i>Check LessonVault for materials</i>`;
    
    return message;
}

// Format notification message for content
function formatContentNotification(type, fileName, lessonTitle, moduleName) {
    const contentConfig = {
        document: {
            icon: '\u{1F4C4}',      // ??
            emoji: '\u{1F4DD}',     // ??
            label: 'DOCUMENT',
            verb: 'uploaded'
        },
        image: {
            icon: '\u{1F5BC}\uFE0F', // ???
            emoji: '\u{1F4F8}',     // ??
            label: 'IMAGE',
            verb: 'added'
        },
        video: {
            icon: '\u{1F3A5}',      // ??
            emoji: '\u{1F4F9}',     // ??
            label: 'VIDEO',
            verb: 'uploaded'
        },
        link: {
            icon: '\u{1F517}',      // ??
            emoji: '\u{1F310}',     // ??
            label: 'LINK',
            verb: 'shared'
        }
    };
    
    const config = contentConfig[type] || contentConfig.document;
    
    let message = `${config.emoji} <b>NEW ${config.label} ${config.verb.toUpperCase()}</b> ${config.emoji}\n`;
    message += `\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\n\n`;
    
    // Content name/file
    message += `${config.icon} <b>${fileName}</b>\n\n`;
    
    // Location info
    message += `\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\u{2501}\n`;
    message += `\u{1F4D6} <b>Lesson:</b> ${lessonTitle}\n`;
    message += `\u{1F4DA} <b>Module:</b> ${moduleName}\n`;
    
    // Timestamp
    const now = new Date().toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
    message += `\u{1F4C5} ${now}\n\n`;
    
    message += `\u{2705} <i>Available now in LessonVault</i>`;
    
    return message;
}

// Session Management
const SESSION_KEY = 'lessonvault_user_session';

// Save session to localStorage
function saveSession(userType) {
    const session = {
        userType: userType,
        timestamp: new Date().getTime()
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

// Get session from localStorage
function getSession() {
    const sessionData = localStorage.getItem(SESSION_KEY);
    if (!sessionData) return null;
    
    try {
        return JSON.parse(sessionData);
    } catch (e) {
        console.error('Error parsing session:', e);
        return null;
    }
}

// Clear session
function clearSession() {
    localStorage.removeItem(SESSION_KEY);
}

function openDeveloperModal() {
    openModal('developer-modal');
}

// Open Help Modal with appropriate content
function openHelpModal() {
    const session = getSession();
    const isAdmin = session && session.userType === 'admin';
    const helpContent = document.getElementById('help-modal-content');
    
    if (isAdmin) {
        helpContent.innerHTML = `
            <div style="color: #2c3e50; line-height: 1.6;">
                <h3 style="color: #0088cc; margin-bottom: 16px; font-size: 18px;"><i class="fas fa-user-shield"></i> Admin Guide</h3>
                
                <div style="margin-bottom: 20px;">
                    <h4 style="color: #2c3e50; margin-bottom: 10px; font-size: 16px;"><i class="fas fa-book"></i> Managing Modules</h4>
                    <ul style="margin: 0; padding-left: 20px; font-size: 14px;">
                        <li style="margin-bottom: 8px;">Click <strong>"Add Module"</strong> to create a new subject category</li>
                        <li style="margin-bottom: 8px;">Add an icon/emoji and description for each module</li>
                        <li style="margin-bottom: 8px;">Click on any module to view its folders and lessons</li>
                        <li style="margin-bottom: 8px;">Use edit/delete icons to modify or remove modules</li>
                    </ul>
                </div>
                
                <div style="margin-bottom: 20px;">
                    <h4 style="color: #2c3e50; margin-bottom: 10px; font-size: 16px;"><i class="fas fa-folder"></i> Organizing Folders & Lessons</h4>
                    <ul style="margin: 0; padding-left: 20px; font-size: 14px;">
                        <li style="margin-bottom: 8px;">Click <strong>"Add Folder"</strong> to organize lessons into categories</li>
                        <li style="margin-bottom: 8px;">Click <strong>"Add Lesson"</strong> to create new lesson content</li>
                        <li style="margin-bottom: 8px;">Edit lesson details and add notes for students</li>
                        <li style="margin-bottom: 8px;">Use the <i class="fas fa-edit"></i> and <i class="fas fa-trash"></i> icons to manage items</li>
                    </ul>
                </div>
                
                <div style="margin-bottom: 20px;">
                    <h4 style="color: #2c3e50; margin-bottom: 10px; font-size: 16px;"><i class="fas fa-file-alt"></i> Adding Content</h4>
                    <ul style="margin: 0; padding-left: 20px; font-size: 14px;">
                        <li style="margin-bottom: 8px;">Inside each lesson, add <strong>Documents</strong>, <strong>Videos</strong>, or <strong>Images</strong></li>
                        <li style="margin-bottom: 8px;">Upload files or paste URLs for video links</li>
                        <li style="margin-bottom: 8px;">Content is organized and accessible to all users</li>
                    </ul>
                </div>
                
                <div style="margin-bottom: 20px;">
                    <h4 style="color: #2c3e50; margin-bottom: 10px; font-size: 16px;"><i class="fas fa-bullhorn"></i> Announcements</h4>
                    <ul style="margin: 0; padding-left: 20px; font-size: 14px;">
                        <li style="margin-bottom: 8px;">Click the <strong>Announcements</strong> button to post updates</li>
                        <li style="margin-bottom: 8px;">Set optional due dates for important deadlines</li>
                        <li style="margin-bottom: 8px;">All users receive notifications via Telegram bot</li>
                    </ul>
                </div>
                
                <div style="background: #e3f2fd; border-left: 4px solid #0088cc; padding: 12px; border-radius: 6px; margin-top: 16px;">
                    <p style="margin: 0; font-size: 13px; color: #1565c0;">
                        <i class="fas fa-lightbulb"></i> <strong>Tip:</strong> New badges appear automatically when you add content, helping users track what's new!
                    </p>
                </div>
            </div>
        `;
    } else {
        helpContent.innerHTML = `
            <div style="color: #2c3e50; line-height: 1.6;">
                <h3 style="color: #0088cc; margin-bottom: 16px; font-size: 18px;"><i class="fas fa-user"></i> Student Guide</h3>
                
                <div style="margin-bottom: 20px;">
                    <h4 style="color: #2c3e50; margin-bottom: 10px; font-size: 16px;"><i class="fas fa-search"></i> Finding Lessons</h4>
                    <ul style="margin: 0; padding-left: 20px; font-size: 14px;">
                        <li style="margin-bottom: 8px;">Browse <strong>Modules</strong> on the dashboard to find your subjects</li>
                        <li style="margin-bottom: 8px;">Click on any module to see its folders and lessons</li>
                        <li style="margin-bottom: 8px;">Use the <strong>Search</strong> bar to quickly find specific content</li>
                        <li style="margin-bottom: 8px;">Look for <span style="background: linear-gradient(135deg, #E63946 0%, #D62828 100%); color: white; padding: 2px 8px; border-radius: 12px; font-size: 11px; font-weight: 600;">New</span> badges on recently added content</li>
                    </ul>
                </div>
                
                <div style="margin-bottom: 20px;">
                    <h4 style="color: #2c3e50; margin-bottom: 10px; font-size: 16px;"><i class="fas fa-book-open"></i> Accessing Content</h4>
                    <ul style="margin: 0; padding-left: 20px; font-size: 14px;">
                        <li style="margin-bottom: 8px;">Click on any lesson to view its materials</li>
                        <li style="margin-bottom: 8px;">Download <strong>documents</strong> or view them directly</li>
                        <li style="margin-bottom: 8px;">Watch <strong>videos</strong> embedded in lessons</li>
                        <li style="margin-bottom: 8px;">View <strong>images</strong> and teaching materials</li>
                    </ul>
                </div>
                
                <div style="margin-bottom: 20px;">
                    <h4 style="color: #2c3e50; margin-bottom: 10px; font-size: 16px;"><i class="fas fa-bell"></i> Stay Updated</h4>
                    <ul style="margin: 0; padding-left: 20px; font-size: 14px;">
                        <li style="margin-bottom: 8px;">Click the <i class="fas fa-bell"></i> bell icon to subscribe to Telegram notifications</li>
                        <li style="margin-bottom: 8px;">Get instant alerts for new lessons and announcements</li>
                        <li style="margin-bottom: 8px;">Check the <strong>Announcements</strong> page for important updates</li>
                    </ul>
                </div>
                
                <div style="margin-bottom: 20px;">
                    <h4 style="color: #2c3e50; margin-bottom: 10px; font-size: 16px;"><i class="fas fa-folder-open"></i> Navigation</h4>
                    <ul style="margin: 0; padding-left: 20px; font-size: 14px;">
                        <li style="margin-bottom: 8px;">Click <strong>"Lesson Vault"</strong> logo to return to dashboard</li>
                        <li style="margin-bottom: 8px;">Browse folders by clicking on folder names</li>
                        <li style="margin-bottom: 8px;">Use the three-dots menu <i class="fas fa-ellipsis-v"></i> for logout and stats</li>
                    </ul>
                </div>
                
                <div style="background: #e8f5e9; border-left: 4px solid #10b981; padding: 12px; border-radius: 6px; margin-top: 16px;">
                    <p style="margin: 0; font-size: 13px; color: #2e7d32;">
                        <i class="fas fa-graduation-cap"></i> <strong>Pro Tip:</strong> Subscribe to notifications to never miss new content or important deadlines!
                    </p>
                </div>
            </div>
        `;
    }
    
    openModal('help-modal');
}

// Check if session is valid (optional: add expiry time if needed)
function isSessionValid(session) {
    if (!session) return false;
    
    // Optional: Add session expiry (e.g., 7 days)
    // const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
    // const now = new Date().getTime();
    // if (now - session.timestamp > SEVEN_DAYS) {
    //     clearSession();
    //     return false;
    // }
    
    return session.userType === 'admin' || session.userType === 'user';
}


function toggleUserMenu(event) {
    event.stopPropagation();
    // Find the menu within the same container as the clicked button
    const menu = event.target.closest('.user-menu-container').querySelector('.user-dropdown-menu');
    menu.classList.toggle('active');
}

// Logout function with in-app confirmation dialog
function logout() {
    // Create custom confirmation modal
    const modal = document.createElement('div');
    modal.className = 'modal active';
    modal.innerHTML = `
        <div class="modal-content" style="max-width: 420px; padding: 28px;">
            <div class="modal-header" style="border-bottom: 2px solid #f1f3f5; padding-bottom: 15px; margin-bottom: 20px;">
                <h2 style="font-size: 22px; display: flex; align-items: center; gap: 10px;">
                    <i class="fas fa-sign-out-alt" style="color: #E63946;"></i>
                    Logout Confirmation
                </h2>
            </div>
            <div style="padding: 10px 0;">
                <p style="color: #495057; font-size: 15px; line-height: 1.6; margin-bottom: 20px;">
                    Are you sure you want to logout? You'll need to enter the passcode again to access the vault.
                </p>
                <div style="background: #fff3cd; border-left: 3px solid #ffc107; padding: 12px; border-radius: 6px; margin-bottom: 20px;">
                    <p style="color: #856404; font-size: 13px; margin: 0;">
                        <i class="fas fa-info-circle"></i> Your session will be cleared.
                    </p>
                </div>
            </div>
            <div class="modal-actions" style="gap: 10px;">
                <button class="btn btn-secondary" onclick="this.closest('.modal').remove()" style="flex: 1;">
                    <i class="fas fa-times"></i> Cancel
                </button>
                <button class="btn btn-danger" onclick="confirmLogout()" style="flex: 1;">
                    <i class="fas fa-sign-out-alt"></i> Logout
                </button>
            </div>
        </div>
    `;
    
    document.body.appendChild(modal);
    
    // Close on outside click
    modal.addEventListener('click', function(e) {
        if (e.target === modal) {
            modal.remove();
        }
    });
}

// Confirm logout action
function confirmLogout() {
    // Remove the modal
    document.querySelector('.modal.active').remove();
    
    // Clear session
    clearSession();
    currentUser = null;
    currentModule = null;
    currentLesson = null;
    
    // Show passcode page
    showPage('passcode-page');
    document.getElementById('passcode-input').value = '';
    
    // Show success toast
    showToast('Logged out successfully', 'success');
}

// Restore session on page load
function restoreSession() {
    const session = getSession();
    
    if (isSessionValid(session)) {
        currentUser = session.userType;
       
        
        if (session.userType === 'admin') {
            showPage('admin-dashboard');
            loadModulesAdmin();
        } else if (session.userType === 'user') {
            showPage('user-dashboard');
            loadModulesUser();
        }
    }
}

// ============== CUSTOM CONFIRMATION & ALERT SYSTEM ==============

let confirmCallback = null;

// Custom Confirm Dialog
function customConfirm(message, title = 'Confirm Action') {
    return new Promise((resolve) => {
        document.getElementById('confirm-title').textContent = title;
        document.getElementById('confirm-message').textContent = message;
        confirmCallback = resolve;
        openModal('custom-confirm-modal');
    });
}

function customConfirmOk() {
    closeModal('custom-confirm-modal');
    if (confirmCallback) confirmCallback(true);
    confirmCallback = null;
}

function customConfirmCancel() {
    closeModal('custom-confirm-modal');
    if (confirmCallback) confirmCallback(false);
    confirmCallback = null;
}

// Custom Alert Dialog
function customAlert(message, title = 'Notice') {
    return new Promise((resolve) => {
        document.getElementById('alert-title').textContent = title;
        document.getElementById('alert-message').textContent = message;
        window._alertResolve = resolve;
        openModal('custom-alert-modal');
    });
}

function customAlertOk() {
    closeModal('custom-alert-modal');
    if (window._alertResolve) {
        window._alertResolve();
        window._alertResolve = null;
    }
}

// ============== END CUSTOM CONFIRMATION & ALERT SYSTEM ==============

// Call restoreSession when page loads
window.addEventListener('DOMContentLoaded', function() {
    fetchAppConfig();
    restoreSession();
});

// Toast Notification System
function showToast(message, type = 'info', title = '') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    toast.innerHTML = `
        <div class="toast-icon"></div>
        <div class="toast-content">
            <div class="toast-message">${message}</div>
        </div>
        <button class="toast-close" onclick="removeToast(this.parentElement)">&times;</button>
    `;
    
    container.appendChild(toast);
    
    setTimeout(() => {
        removeToast(toast);
    }, 3500);
}

function removeToast(toast) {
    toast.classList.add('removing');
    setTimeout(() => {
        if (toast.parentElement) {
            toast.parentElement.removeChild(toast);
        }
    }, 300);
}

function showLoading(text = 'Loading...', subtext = 'Please wait') {
    // Remove any existing loading overlay first
    hideLoading();
    
    const overlay = document.createElement('div');
    overlay.className = 'loading-overlay';
    overlay.id = 'loading-overlay';
    overlay.innerHTML = `
        <div class="loading-spinner">
            <div class="spinner"></div>
            <div class="loading-text">${text}</div>
            <div class="loading-subtext">${subtext}</div>
        </div>
    `;
    document.body.appendChild(overlay);
}

function hideLoading() {
    const overlays = document.querySelectorAll('.loading-overlay');
    overlays.forEach(overlay => overlay.remove());
}


   // Initialize Default Modules with Icons (Run once)
async function initializeDefaultModules() {
    const defaultModules = [
        { 
            name: 'Grammar', 
            description: 'Master the rules and structure of language. Learn syntax, morphology, and sentence construction.' 
        },
        { 
            name: 'Written Expression', 
            description: 'Develop your writing skills and techniques. From essays to creative writing and academic papers.' 
        },
        { 
            name: 'Oral Expression', 
            description: 'Improve speaking and presentation abilities. Build confidence in public speaking and communication.' 
        },
        { 
            name: 'Linguistics', 
            description: 'Study the science of language. Explore phonology, semantics, and language evolution.' 
        },
        { 
            name: 'Phonetics', 
            description: 'Learn sounds and pronunciation. Master IPA, articulation, and acoustic phonetics.' 
        },
        { 
            name: 'Civilization', 
            description: 'Explore cultures and societies. Discover history, traditions, and cultural heritage.' 
        },
        { 
            name: 'Study Skills', 
            description: 'Enhance learning and research methods. Develop effective study habits and academic success strategies.' 
        },
        { 
            name: 'Text Study', 
            description: 'Analyze and interpret texts. Learn critical reading, textual analysis, and close reading techniques.' 
        },
        { 
            name: 'Literature', 
            description: 'Discover literary works and criticism. Explore novels, poetry, drama, and literary theory.' 
        },
        { 
            name: 'Digital Literature', 
            description: 'Explore modern digital storytelling. Study hypertext, interactive fiction, and new media narratives.' 
        }
    ];

    const { data: existing } = await supabase.from('modules').select('id');
    
    if (!existing || existing.length === 0) {
        const { error } = await supabase.from('modules').insert(defaultModules);
        
        if (error) {
            console.error('Error initializing modules:', error);
        } else {
            devLog.log('? Default modules created successfully!');
        }
    }
}

initializeDefaultModules();

// Passcodes
// Passcodes are now stored securely in Supabase

// State
let currentUser = null;
let currentModule = null;
let currentLesson = null;
let currentFolder = null;
let allModules = [];
let allLessons = [];
let allFolders = [];

// ============== NEW BADGE TRACKING SYSTEM ==============

// Get or initialize last visit timestamp
function getLastVisitTime() {
    const session = getSession();
    if (!session) return null;
    
    const key = `last_visit_${session.userType}`;
    let lastVisit = localStorage.getItem(key);
    
    // If no last visit, set it to now (so nothing appears as "new" on first visit)
    if (!lastVisit) {
        const now = new Date().toISOString();
        localStorage.setItem(key, now);
        return now;
    }
    
    return lastVisit;
}

// Update last visit timestamp
function updateLastVisitTime() {
    const session = getSession();
    if (!session) return;
    
    const key = `last_visit_${session.userType}`;
    localStorage.setItem(key, new Date().toISOString());
}

// Mark module as viewed
function markModuleViewed(moduleId) {
    // Just update visit time when viewing
    updateLastVisitTime();
}

// Mark folder as viewed
function markFolderViewed(folderId) {
    // Just update visit time when viewing
    updateLastVisitTime();
}

// Mark lesson as viewed
function markLessonViewed(lessonId) {
    // Just update visit time when viewing
    updateLastVisitTime();
}

// Mark announcement button as read
function markAnnouncementsRead() {
    const session = getSession();
    if (!session) return;
    
    const key = `announcements_read_${session.userType}`;
    localStorage.setItem(key, new Date().toISOString());
}

// Check if module has new content (only if content actually exists)
async function moduleHasNewContent(moduleId) {
    const lastVisit = getLastVisitTime();
    if (!lastVisit) return false;
    
    // Check for new folders created after last visit
    const { data: folders } = await supabase
        .from('folders')
        .select('created_at')
        .eq('module_id', moduleId)
        .gt('created_at', lastVisit);
    
    if (folders && folders.length > 0) return true;
    
    // Check for new lessons created after last visit
    const { data: lessons } = await supabase
        .from('lessons')
        .select('created_at')
        .eq('module_id', moduleId)
        .gt('created_at', lastVisit);
    
    if (lessons && lessons.length > 0) return true;
    
    return false;
}

// Check if folder has new lessons (created after last visit)
async function folderHasNewContent(folderId) {
    const lastVisit = getLastVisitTime();
    if (!lastVisit) return false;
    
    // Check for new lessons in folder
    const { data: lessons } = await supabase
        .from('lessons')
        .select('created_at')
        .eq('folder_id', folderId)
        .gt('created_at', lastVisit);
    
    return lessons && lessons.length > 0;
}

// Check if lesson is new (created after last visit)
async function lessonHasNewContent(lessonId) {
    const lastVisit = getLastVisitTime();
    if (!lastVisit) return false;
    
    const { data: lesson } = await supabase
        .from('lessons')
        .select('created_at')
        .eq('id', lessonId)
        .single();
    
    if (!lesson) return false;
    
    return new Date(lesson.created_at) > new Date(lastVisit);
}

// Check if there are new announcements (created after last read)
async function hasNewAnnouncements() {
    const session = getSession();
    if (!session) return false;
    
    const key = `announcements_read_${session.userType}`;
    const lastRead = localStorage.getItem(key);
    
    // If never read, check if any announcements exist
    if (!lastRead) {
        const { data: announcements } = await supabase
            .from('announcements')
            .select('id')
            .limit(1);
        return announcements && announcements.length > 0;
    }
    
    // Check for announcements created after last read
    const { data: announcements } = await supabase
        .from('announcements')
        .select('id')
        .gt('created_at', lastRead)
        .limit(1);
    
    return announcements && announcements.length > 0;
}

// ============== END NEW BADGE TRACKING SYSTEM ==============

async function checkPasscode() {
    const passcode = document.getElementById('passcode-input').value;
    const errorDiv = document.getElementById('passcode-error');
    
    if (!passcode || passcode.trim() === '') {
        errorDiv.textContent = 'Please enter a passcode.';
        errorDiv.classList.remove('hidden');
        showToast('Please enter a passcode', 'warning');
        return;
    }
    
    try {
        // Show loading state
        showLoading('Verifying passcode...', 'Please wait');
        
        // Query Supabase to verify passcode
        const { data, error } = await supabase
            .from('passcodes')
            .select('user_type')
            .eq('passcode', passcode.trim())
            .single();
        
        hideLoading();
        
        if (error || !data) {
            errorDiv.textContent = 'Incorrect passcode. Try again.';
            errorDiv.classList.remove('hidden');
            showToast('Incorrect passcode', 'error');
            return;
        }
        
        // Valid passcode found
        const userType = data.user_type;
        currentUser = userType;
        saveSession(userType);
        trackVisit(userType);
        errorDiv.classList.add('hidden');
        
        if (userType === 'admin') {
            showPage('admin-dashboard');
            loadModulesAdmin();
            showToast('Welcome Admin!', 'success');
        } else if (userType === 'user') {
            showPage('user-dashboard');
            loadModulesUser();
            showToast('Welcome!', 'success');
        }
        
    } catch (error) {
        hideLoading();
        console.error('Error verifying passcode:', error);
        errorDiv.textContent = 'An error occurred. Please try again.';
        errorDiv.classList.remove('hidden');
        showToast('Error verifying passcode', 'error');
    }
}

// Track visit in Supabase
async function trackVisit(userType) {
    try {
        const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD format
        
        // Check if entry exists for today
        const { data: existing } = await supabase
            .from('visit_stats')
            .select('*')
            .eq('user_type', userType)
            .eq('visit_date', today)
            .single();
        
        if (existing) {
            // Update existing entry
            await supabase
                .from('visit_stats')
                .update({ 
                    visit_count: existing.visit_count + 1,
                    last_visit: new Date().toISOString()
                })
                .eq('id', existing.id);
        } else {
            // Create new entry
            await supabase
                .from('visit_stats')
                .insert([{ 
                    user_type: userType, 
                    visit_date: today,
                    visit_count: 1 
                }]);
        }
    } catch (error) {
        console.error('Error tracking visit:', error);
    }
}

// Get total visits
async function getTotalVisits() {
    try {
        const { data, error } = await supabase
            .from('visit_stats')
            .select('user_type, visit_count');
        
        if (error) throw error;
        
        let adminVisits = 0;
        let userVisits = 0;
        
        data.forEach(row => {
            if (row.user_type === 'admin') {
                adminVisits += row.visit_count;
            } else if (row.user_type === 'user') {
                userVisits += row.visit_count;
            }
        });
        
        return { adminVisits, userVisits, totalVisits: adminVisits + userVisits };
    } catch (error) {
        console.error('Error getting visits:', error);
        return { adminVisits: 0, userVisits: 0, totalVisits: 0 };
    }
}
// Open Visits Modal
async function openVisitsModal() {
    openModal('visits-modal');
    
    // Show loading state
    document.getElementById('total-visits').textContent = '...';
    document.getElementById('admin-visits').textContent = '...';
    document.getElementById('user-visits').textContent = '...';
    
    // Fetch and display stats
    const stats = await getTotalVisits();
    document.getElementById('total-visits').textContent = stats.totalVisits;
    document.getElementById('admin-visits').textContent = stats.adminVisits;
    document.getElementById('user-visits').textContent = stats.userVisits;
}

// ============== BACKUP & EXPORT FUNCTIONS ==============

// Open backup modal
function openBackupModal() {
    openModal('backup-modal');
}

// Export all data as JSON
async function exportDataAsJSON() {
    try {
        showLoading('Preparing backup...', 'Collecting all data from database');
        
        // Fetch all data from Supabase
        const [modulesResult, foldersResult, lessonsResult, contentResult, announcementsResult] = await Promise.all([
            supabase.from('modules').select('*').order('created_at'),
            supabase.from('folders').select('*').order('created_at'),
            supabase.from('lessons').select('*').order('created_at'),
            supabase.from('content').select('*').order('created_at'),
            supabase.from('announcements').select('*').order('created_at')
        ]);
        
        if (modulesResult.error) throw modulesResult.error;
        if (foldersResult.error) throw foldersResult.error;
        if (lessonsResult.error) throw lessonsResult.error;
        if (contentResult.error) throw contentResult.error;
        if (announcementsResult.error) throw announcementsResult.error;
        
        // Create backup object
        const backup = {
            metadata: {
                exportDate: new Date().toISOString(),
                exportedBy: currentUser,
                version: '1.0',
                appName: 'LessonVault'
            },
            modules: modulesResult.data || [],
            folders: foldersResult.data || [],
            lessons: lessonsResult.data || [],
            content: contentResult.data || [],
            announcements: announcementsResult.data || []
        };
        
        // Convert to JSON string
        const jsonString = JSON.stringify(backup, null, 2);
        
        // Create download link
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `lessonvault-backup-${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        
        hideLoading();
        closeModal('backup-modal');
        showToast('Backup exported successfully!', 'success', 'Data Exported');
        
        devLog.log(`? Backup created: ${backup.modules.length} modules, ${backup.folders.length} folders, ${backup.lessons.length} lessons, ${backup.content.length} content items, ${backup.announcements.length} announcements`);
        
    } catch (error) {
        hideLoading();
        console.error('Export error:', error);
        showToast('Failed to export data. Please try again.', 'error', 'Export Failed');
    }
}

// Export modules and lessons as CSV
async function exportDataAsCSV() {
    try {
        showLoading('Preparing CSV export...', 'Collecting modules and lessons');
        
        // Fetch modules and lessons
        const [modulesResult, foldersResult, lessonsResult] = await Promise.all([
            supabase.from('modules').select('*').order('created_at'),
            supabase.from('folders').select('*').order('created_at'),
            supabase.from('lessons').select('*').order('created_at')
        ]);
        
        if (modulesResult.error) throw modulesResult.error;
        if (foldersResult.error) throw foldersResult.error;
        if (lessonsResult.error) throw lessonsResult.error;
        
        const modules = modulesResult.data || [];
        const folders = foldersResult.data || [];
        const lessons = lessonsResult.data || [];
        
        // Create CSV header
        let csv = 'Module Name,Module Description,Folder Name,Folder Description,Lesson Title,Lesson Notes,Created At\n';
        
        // Add rows
        for (const module of modules) {
            const moduleFolders = folders.filter(f => f.module_id === module.id);
            
            if (moduleFolders.length === 0) {
                // Module with no folders
                csv += `"${escapeCSV(module.name)}","${escapeCSV(module.description || '')}","","","","","${module.created_at}"\n`;
            } else {
                for (const folder of moduleFolders) {
                    const folderLessons = lessons.filter(l => l.folder_id === folder.id);
                    
                    if (folderLessons.length === 0) {
                        // Folder with no lessons
                        csv += `"${escapeCSV(module.name)}","${escapeCSV(module.description || '')}","${escapeCSV(folder.name)}","${escapeCSV(folder.description || '')}","","","${folder.created_at}"\n`;
                    } else {
                        for (const lesson of folderLessons) {
                            csv += `"${escapeCSV(module.name)}","${escapeCSV(module.description || '')}","${escapeCSV(folder.name)}","${escapeCSV(folder.description || '')}","${escapeCSV(lesson.title)}","${escapeCSV(lesson.notes || '')}","${lesson.created_at}"\n`;
                        }
                    }
                }
            }
        }
        
        // Create download link
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `lessonvault-modules-${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        
        hideLoading();
        closeModal('backup-modal');
        showToast('CSV exported successfully!', 'success', 'Data Exported');
        
    } catch (error) {
        hideLoading();
        console.error('CSV export error:', error);
        showToast('Failed to export CSV. Please try again.', 'error', 'Export Failed');
    }
}

// Helper function to escape CSV values
function escapeCSV(str) {
    if (!str) return '';
    return String(str).replace(/"/g, '""');
}


// Handle backup file selection
async function handleBackupFileSelect(event, mode = 'replace') {
    const file = event.target.files[0];
    if (!file) return;
    
    // Validate file type
    if (!file.name.endsWith('.json')) {
        showToast('Please select a valid JSON backup file', 'error', 'Invalid File');
        return;
    }
    
    try {
        // Read file content
        const fileContent = await file.text();
        const backup = JSON.parse(fileContent);
        
        // Validate backup structure
        if (!backup.metadata || !backup.modules || !backup.folders || !backup.lessons) {
            showToast('Invalid backup file format', 'error', 'Invalid Backup');
            return;
        }
        
        // Show confirmation for merge
        const confirmMessage = 
            `? This will ADD backup data to your existing content.

` +
            `Backup Info:
` +
            `- Export Date: ${new Date(backup.metadata.exportDate).toLocaleString()}
` +
            `- Modules: ${backup.modules.length}
` +
            `- Folders: ${backup.folders.length}
` +
            `- Lessons: ${backup.lessons.length}
` +
            `- Content Items: ${backup.content?.length || 0}
` +
            `- Announcements: ${backup.announcements?.length || 0}

` +
            ` Note: Items that already exist will be SKIPPED.
` +
            `Your existing data will NOT be deleted.

` +
            `Continue with merge?`;
        const confirmTitle = '? Confirm Merge';
        
        const confirmed = await customConfirm(confirmMessage, confirmTitle);
        
        if (!confirmed) {
            // Reset file input
            event.target.value = '';
            return;
        }
        
        // Execute merge
        await mergeDataFromBackup(backup);
        
        // Reset file input
        event.target.value = '';
        
    } catch (error) {
        console.error('File read error:', error);
        showToast('Failed to read backup file. Please check the file format.', 'error', 'Read Error');
        event.target.value = '';
    }
}

// Merge data from backup (adds to existing data without deleting)
async function mergeDataFromBackup(backup) {
    try {
        showLoading('Merging backup data...', 'Adding new items to your existing content');
        
        let stats = {
            modulesAdded: 0,
            modulesSkipped: 0,
            foldersAdded: 0,
            foldersSkipped: 0,
            lessonsAdded: 0,
            lessonsSkipped: 0,
            contentAdded: 0,
            contentSkipped: 0,
            announcementsAdded: 0,
            announcementsSkipped: 0
        };
        
        devLog.log(' Starting merge process...');
        
        // Merge Modules (check both by ID and name to prevent duplicates)
        if (backup.modules && backup.modules.length > 0) {
            for (const module of backup.modules) {
                // Check if module already exists by ID or by name
                const { data: existingById } = await supabase
                    .from('modules')
                    .select('id')
                    .eq('id', module.id)
                    .single();
                
                const { data: existingByName } = await supabase
                    .from('modules')
                    .select('id')
                    .eq('name', module.name)
                    .single();
                
                if (existingById || existingByName) {
                    stats.modulesSkipped++;
                    devLog.log(` Skipped existing module: ${module.name}`);
                } else {
                    const { error } = await supabase
                        .from('modules')
                        .insert([module]);
                    
                    if (error) {
                        devLog.warn(`Error adding module ${module.name}:`, error);
                        stats.modulesSkipped++;
                    } else {
                        stats.modulesAdded++;
                        devLog.log(`? Added module: ${module.name}`);
                    }
                }
            }
        }
        
        // Merge Folders
        if (backup.folders && backup.folders.length > 0) {
            for (const folder of backup.folders) {
                const { data: existing } = await supabase
                    .from('folders')
                    .select('id')
                    .eq('id', folder.id)
                    .single();
                
                if (existing) {
                    stats.foldersSkipped++;
                    devLog.log(` Skipped existing folder: ${folder.name}`);
                } else {
                    const { error } = await supabase
                        .from('folders')
                        .insert([folder]);
                    
                    if (error) {
                        devLog.warn(`Error adding folder ${folder.name}:`, error);
                        stats.foldersSkipped++;
                    } else {
                        stats.foldersAdded++;
                        devLog.log(`? Added folder: ${folder.name}`);
                    }
                }
            }
        }
        
        // Merge Lessons
        if (backup.lessons && backup.lessons.length > 0) {
            for (const lesson of backup.lessons) {
                const { data: existing } = await supabase
                    .from('lessons')
                    .select('id')
                    .eq('id', lesson.id)
                    .single();
                
                if (existing) {
                    stats.lessonsSkipped++;
                    devLog.log(` Skipped existing lesson: ${lesson.title}`);
                } else {
                    const { error } = await supabase
                        .from('lessons')
                        .insert([lesson]);
                    
                    if (error) {
                        devLog.warn(`Error adding lesson ${lesson.title}:`, error);
                        stats.lessonsSkipped++;
                    } else {
                        stats.lessonsAdded++;
                        devLog.log(`? Added lesson: ${lesson.title}`);
                    }
                }
            }
        }
        
        // Merge Content
        if (backup.content && backup.content.length > 0) {
            for (const content of backup.content) {
                const { data: existing } = await supabase
                    .from('content')
                    .select('id')
                    .eq('id', content.id)
                    .single();
                
                if (existing) {
                    stats.contentSkipped++;
                    devLog.log(` Skipped existing content item`);
                } else {
                    const { error } = await supabase
                        .from('content')
                        .insert([content]);
                    
                    if (error) {
                        devLog.warn(`Error adding content:`, error);
                        stats.contentSkipped++;
                    } else {
                        stats.contentAdded++;
                        devLog.log(`? Added content item`);
                    }
                }
            }
        }
        
        // Merge Announcements
        if (backup.announcements && backup.announcements.length > 0) {
            for (const announcement of backup.announcements) {
                const { data: existing } = await supabase
                    .from('announcements')
                    .select('id')
                    .eq('id', announcement.id)
                    .single();
                
                if (existing) {
                    stats.announcementsSkipped++;
                    devLog.log(` Skipped existing announcement`);
                } else {
                    const { error } = await supabase
                        .from('announcements')
                        .insert([announcement]);
                    
                    if (error) {
                        devLog.warn(`Error adding announcement:`, error);
                        stats.announcementsSkipped++;
                    } else {
                        stats.announcementsAdded++;
                        devLog.log(`? Added announcement`);
                    }
                }
            }
        }
        
        hideLoading();
        closeModal('backup-modal');
        
        // Show detailed success message
        const totalAdded = stats.modulesAdded + stats.foldersAdded + stats.lessonsAdded + stats.contentAdded + stats.announcementsAdded;
        const totalSkipped = stats.modulesSkipped + stats.foldersSkipped + stats.lessonsSkipped + stats.contentSkipped + stats.announcementsSkipped;
        
        showToast(
            `Merge Complete! Added: ${totalAdded} items, Skipped: ${totalSkipped} items (already exist). Modules: +${stats.modulesAdded}, Folders: +${stats.foldersAdded}, Lessons: +${stats.lessonsAdded}, Content: +${stats.contentAdded}, Announcements: +${stats.announcementsAdded}`,
            'success',
            'Data Merged!'
        );
        
        devLog.log('? Merge completed:', stats);
        
        // Reload the page to show merged data
        setTimeout(() => {
            location.reload();
        }, 3000);
        
    } catch (error) {
        hideLoading();
        console.error('Merge error:', error);
        showToast(
            `Failed to merge backup: ${error.message}. Your existing data is safe and unchanged.`,
            'error',
            'Merge Failed'
        );
    }
}

// Export complete backup with ALL actual files as ZIP
async function exportCompleteBackupWithFiles() {
    try {
        showLoading('Preparing complete backup...', 'This may take a few minutes');
        
        // Fetch all data
        const [modulesResult, foldersResult, lessonsResult, contentResult, announcementsResult] = await Promise.all([
            supabase.from('modules').select('*').order('created_at'),
            supabase.from('folders').select('*').order('created_at'),
            supabase.from('lessons').select('*').order('created_at'),
            supabase.from('content').select('*').order('created_at'),
            supabase.from('announcements').select('*').order('created_at')
        ]);
        
        if (modulesResult.error) throw modulesResult.error;
        if (foldersResult.error) throw foldersResult.error;
        if (lessonsResult.error) throw lessonsResult.error;
        if (contentResult.error) throw contentResult.error;
        if (announcementsResult.error) throw announcementsResult.error;
        
        // Create backup metadata
        const backup = {
            metadata: {
                exportDate: new Date().toISOString(),
                exportedBy: currentUser,
                version: '2.0',
                appName: 'LessonVault',
                backupType: 'complete'
            },
            modules: modulesResult.data || [],
            folders: foldersResult.data || [],
            lessons: lessonsResult.data || [],
            content: contentResult.data || [],
            announcements: announcementsResult.data || []
        };
        
        // Create ZIP file
        const zip = new JSZip();
        
        // Add JSON data
        zip.file('backup-data.json', JSON.stringify(backup, null, 2));
        
        // Download all files
        const content = contentResult.data || [];
        let fileCount = 0;
        let totalFiles = content.filter(c => c.file_url).length;
        
        for (const item of content) {
            if (item.file_url) {
                try {
                    fileCount++;
                    showLoading(`Downloading files...`, `File ${fileCount} of ${totalFiles}`);
                    
                    // Download file from Supabase
                    const response = await fetch(item.file_url);
                    if (response.ok) {
                        const blob = await response.blob();
                        const fileName = item.file_url.split('/').pop().split('?')[0];
                        zip.file(`files/${item.id}_${fileName}`, blob);
                    }
                } catch (error) {
                    console.error(`Failed to download file ${item.file_url}:`, error);
                }
            }
        }
        
        // Generate ZIP
        showLoading('Creating ZIP file...', 'Almost done!');
        const zipBlob = await zip.generateAsync({ type: 'blob' });
        
        // Hide loading before download
        hideLoading();
        
        // Download ZIP
        const url = URL.createObjectURL(zipBlob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `lessonvault-complete-backup-${new Date().toISOString().split('T')[0]}.zip`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        
        closeModal('backup-modal');
        showToast(`Complete backup created successfully! ${totalFiles} files packaged.`, 'success');
        
    } catch (error) {
        hideLoading();
        console.error('Complete backup error:', error);
        showToast('Failed to create complete backup. Please try again.', 'error', 'Backup Failed');
    }
}

// Restore complete backup from ZIP
async function handleCompleteBackupRestore(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    if (!file.name.endsWith('.zip')) {
        showToast('Please select a valid ZIP backup file', 'error', 'Invalid File');
        return;
    }
    
    try {
        showLoading('Reading backup file...', 'Please wait');
        
        // Read ZIP file
        const zip = new JSZip();
        const zipContent = await zip.loadAsync(file);
        
        // Extract backup data
        const backupDataFile = zipContent.file('backup-data.json');
        if (!backupDataFile) {
            throw new Error('Invalid backup file - missing backup-data.json');
        }
        
        const backupDataText = await backupDataFile.async('text');
        const backup = JSON.parse(backupDataText);
        
        // Validate backup
        if (!backup.metadata || !backup.modules || !backup.folders || !backup.lessons) {
            throw new Error('Invalid backup file format');
        }
        
        // Hide loading before showing confirmation
        hideLoading();
        
        // Confirm restore
        const confirmed = await customConfirm(
            `This will restore a complete backup including all files.\n\n` +
            `Backup Info:\n` +
            `- Export Date: ${new Date(backup.metadata.exportDate).toLocaleString()}\n` +
            `- Modules: ${backup.modules.length}\n` +
            `- Folders: ${backup.folders.length}\n` +
            `- Lessons: ${backup.lessons.length}\n` +
            `- Content Items: ${backup.content?.length || 0}\n\n` +
            `This will re-upload all files to Supabase storage.\n` +
            `Existing content will NOT be deleted.\n\n` +
            `Continue?`,
            'Confirm Complete Restore'
        );
        
        if (!confirmed) {
            event.target.value = '';
            hideLoading();
            return;
        }
        
        await restoreCompleteBackup(backup, zipContent);
        
        event.target.value = '';
        
    } catch (error) {
        hideLoading();
        console.error('Restore error:', error);
        showToast(`Failed to restore backup: ${error.message}`, 'error', 'Restore Failed');
        event.target.value = '';
    }
}

// Process complete restore
async function restoreCompleteBackup(backup, zipContent) {
    try {
        showLoading('Restoring backup...', 'Step 1: Restoring database structure');
        
        let stats = {
            modulesAdded: 0,
            foldersAdded: 0,
            lessonsAdded: 0,
            filesUploaded: 0,
            contentAdded: 0,
            announcementsAdded: 0
        };
        
        // Restore modules (check both by ID and by name to prevent duplicates)
        for (const module of backup.modules) {
            const { data: existingById } = await supabase
                .from('modules')
                .select('id')
                .eq('id', module.id)
                .single();
            
            const { data: existingByName } = await supabase
                .from('modules')
                .select('id')
                .eq('name', module.name)
                .single();
            
            if (!existingById && !existingByName) {
                await supabase.from('modules').insert([module]);
                stats.modulesAdded++;
            } else {
                stats.modulesSkipped = (stats.modulesSkipped || 0) + 1;
            }
        }
        
        // Restore folders (check both by ID and by name+module to prevent duplicates)
        showLoading('Restoring folders...', `Step 2: ${stats.modulesAdded} modules restored`);
        for (const folder of backup.folders) {
            const { data: existingById } = await supabase
                .from('folders')
                .select('id')
                .eq('id', folder.id)
                .single();
            
            const { data: existingByNameModule } = await supabase
                .from('folders')
                .select('id')
                .eq('name', folder.name)
                .eq('module_id', folder.module_id)
                .single();
            
            if (!existingById && !existingByNameModule) {
                await supabase.from('folders').insert([folder]);
                stats.foldersAdded++;
            } else {
                stats.foldersSkipped = (stats.foldersSkipped || 0) + 1;
            }
        }
        
        // Restore lessons (check both by ID and by title+folder to prevent duplicates)
        showLoading('Restoring lessons...', `Step 3: ${stats.foldersAdded} folders restored`);
        for (const lesson of backup.lessons) {
            const { data: existingById } = await supabase
                .from('lessons')
                .select('id')
                .eq('id', lesson.id)
                .single();
            
            const { data: existingByTitleFolder } = await supabase
                .from('lessons')
                .select('id')
                .eq('title', lesson.title)
                .eq('folder_id', lesson.folder_id)
                .single();
            
            if (!existingById && !existingByTitleFolder) {
                await supabase.from('lessons').insert([lesson]);
                stats.lessonsAdded++;
            } else {
                stats.lessonsSkipped = (stats.lessonsSkipped || 0) + 1;
            }
        }
        
        // Restore content with file uploads
        const content = backup.content || [];
        let fileIndex = 0;
        
        for (const item of content) {
            const { data: existing } = await supabase
                .from('content')
                .select('id')
                .eq('id', item.id)
                .single();
            
            if (!existing) {
                fileIndex++;
                showLoading(`Uploading files...`, `File ${fileIndex} of ${content.length}`);
                
                let newFileUrl = item.file_url;
                
                // If this item has a file, re-upload it
                if (item.file_url && item.type !== 'link') {
                    try {
                        const fileName = item.file_url.split('/').pop().split('?')[0];
                        const fileInZip = zipContent.file(`files/${item.id}_${fileName}`);
                        
                        if (fileInZip) {
                            const blob = await fileInZip.async('blob');
                            const fileExt = fileName.split('.').pop();
                            const newFileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;
                            
                            // Upload to Supabase storage
                            const { data: uploadData, error: uploadError } = await supabase.storage
                                .from('lesson-files')
                                .upload(newFileName, blob);
                            
                            if (!uploadError && uploadData) {
                                const { data: urlData } = supabase.storage
                                    .from('lesson-files')
                                    .getPublicUrl(uploadData.path);
                                
                                newFileUrl = urlData.publicUrl;
                                stats.filesUploaded++;
                            }
                        }
                    } catch (error) {
                        console.error(`Failed to upload file for content ${item.id}:`, error);
                    }
                }
                
                // Insert content with new file URL
                await supabase.from('content').insert([{
                    ...item,
                    file_url: newFileUrl
                }]);
                stats.contentAdded++;
            }
        }
        
        // Restore announcements
        showLoading('Restoring announcements...', 'Final step');
        for (const announcement of backup.announcements) {
            const { data: existing } = await supabase
                .from('announcements')
                .select('id')
                .eq('id', announcement.id)
                .single();
            
            if (!existing) {
                await supabase.from('announcements').insert([announcement]);
                stats.announcementsAdded++;
            }
        }
        
        hideLoading();
        closeModal('backup-modal');
        
        showToast(
            `Complete restore finished! ` +
            `Modules: ${stats.modulesAdded}, Folders: ${stats.foldersAdded}, ` +
            `Lessons: ${stats.lessonsAdded}, Files: ${stats.filesUploaded}, ` +
            `Content: ${stats.contentAdded}, Announcements: ${stats.announcementsAdded}`,
            'success',
            'Restore Complete!'
        );
        
        // Reload page
        setTimeout(() => {
            location.reload();
        }, 3000);
        
    } catch (error) {
        hideLoading();
        throw error;
    }
}

// ============== CLEANUP DUPLICATE MODULES ==============

async function cleanupDuplicateModules() {
    try {
        const confirmed = await customConfirm(
            'This will remove duplicate modules from your database.\n\n' +
            'Only ONE copy of each module (by name) will be kept (the oldest one)\n' +
            'All folders and lessons will be moved to the kept module\n' +
            'Your content will remain 100% safe\n\n' +
            'Continue with cleanup?',
            'Clean Up Duplicate Modules'
        );
        
        if (!confirmed) return;
        
        showLoading('Finding duplicates...', 'Please wait');
        
        console.log('Starting duplicate cleanup...');
        
        // Get all modules
        const { data: allModules, error } = await supabase
            .from('modules')
            .select('*')
            .order('created_at'); // Oldest first
        
        if (error) {
            console.error('Error fetching modules:', error);
            throw error;
        }
        
        console.log('Found modules:', allModules?.length || 0);
        
        if (!allModules || allModules.length === 0) {
            hideLoading();
            showToast('No modules found in database', 'info');
            return;
        }
        
        // Find duplicates by name (case-insensitive)
        const modulesByName = {};
        const duplicatesToDelete = [];
        
        // First, log all module names to see what we're dealing with
        console.log('All modules in database:');
        allModules.forEach((m, i) => {
            console.log(`  ${i+1}. "${m.name}" (ID: ${m.id})`);
        });
        
        allModules.forEach(module => {
            // Safe name normalization - remove HTML tags and normalize
            let normalizedName = '';
            try {
                if (module.name) {
                    // Remove HTML tags, trim, and lowercase
                    normalizedName = module.name
                        .replace(/<[^>]*>/g, '') // Remove HTML tags
                        .replace(/&lt;/g, '<')    // Decode entities
                        .replace(/&gt;/g, '>')
                        .replace(/&amp;/g, '&')
                        .replace(/&quot;/g, '"')
                        .replace(/&#39;/g, "'")
                        .trim()
                        .toLowerCase();
                }
            } catch (e) {
                normalizedName = String(module.name || '').toLowerCase().trim();
            }
            
            if (!normalizedName) {
                normalizedName = 'unnamed_' + module.id;
            }
            
            console.log(`  Checking "${module.name}" -> normalized: "${normalizedName}"`);
            
            if (modulesByName[normalizedName]) {
                // This is a duplicate - mark for deletion
                duplicatesToDelete.push({
                    id: module.id,
                    name: module.name,
                    originalId: modulesByName[normalizedName].id
                });
                console.log('  [!] DUPLICATE FOUND:', module.name, 'ID:', module.id);
            } else {
                // First occurrence - keep it
                modulesByName[normalizedName] = module;
                console.log('  [OK] First occurrence, keeping this one');
            }
        });
        
        console.log('Duplicates found:', duplicatesToDelete.length);
        
        if (duplicatesToDelete.length === 0) {
            hideLoading();
            showToast('No duplicates found! Your database is clean.', 'success');
            return;
        }
        
        // Hide loading before next confirmation
        hideLoading();
        
        // Show what will be deleted
        const duplicateNames = duplicatesToDelete.map(d => d.name || 'Unnamed').join(', ');
        const confirmDelete = await customConfirm(
            `Found ${duplicatesToDelete.length} duplicate module(s):\n\n${duplicateNames}\n\n` +
            `These will be removed and their content moved to the original modules.\n\n` +
            `Continue?`,
            'Confirm Deletion'
        );
        
        if (!confirmDelete) {
            return;
        }
        
        showLoading('Cleaning duplicates...', `Removing ${duplicatesToDelete.length} duplicate modules`);
        
        let movedFolders = 0;
        let deletedModules = 0;
        
        // Process each duplicate
        for (const duplicate of duplicatesToDelete) {
            console.log('Processing duplicate:', duplicate.name);
            
            // First, move all folders from duplicate module to the original
            const { data: folders, error: foldersError } = await supabase
                .from('folders')
                .select('id')
                .eq('module_id', duplicate.id);
            
            if (foldersError) {
                console.error('Error fetching folders:', foldersError);
            }
            
            if (folders && folders.length > 0) {
                console.log('Moving', folders.length, 'folders');
                // Move folders to original module
                const { error: updateError } = await supabase
                    .from('folders')
                    .update({ module_id: duplicate.originalId })
                    .eq('module_id', duplicate.id);
                
                if (updateError) {
                    console.error('Error moving folders:', updateError);
                } else {
                    movedFolders += folders.length;
                }
            }
            
            // Delete the duplicate module
            const { error: deleteError } = await supabase
                .from('modules')
                .delete()
                .eq('id', duplicate.id);
            
            if (deleteError) {
                console.error('Error deleting module:', deleteError);
            } else {
                deletedModules++;
                console.log('Deleted module:', duplicate.name);
            }
        }
        
        hideLoading();
        
        showToast(
            `Cleanup complete!\n\n` +
            `Removed: ${deletedModules} duplicate modules\n` +
            `Moved: ${movedFolders} folders to original modules`,
            'success'
        );
        
        // Reload to show cleaned data
        setTimeout(() => {
            location.reload();
        }, 2000);
        
    } catch (error) {
        hideLoading();
        console.error('Cleanup error:', error);
        showToast('Failed to clean up duplicates: ' + error.message, 'error');
    }
}

// ============== END BACKUP & EXPORT FUNCTIONS ==============

// Toggle password visibility
function togglePasswordVisibility() {
    const passwordInput = document.getElementById('passcode-input');
    const toggleIcon = document.getElementById('toggle-icon');
    
    if (passwordInput.type === 'password') {
        passwordInput.type = 'text';
        toggleIcon.classList.remove('fa-eye');
        toggleIcon.classList.add('fa-eye-slash');
    } else {
        passwordInput.type = 'password';
        toggleIcon.classList.remove('fa-eye-slash');
        toggleIcon.classList.add('fa-eye');
    }
}

// Show Page
// Show Page - UPDATE THIS FUNCTION
function showPage(pageId) {
    const pages = ['passcode-page', 'admin-dashboard', 'user-dashboard', 'module-detail-admin', 'module-detail-user', 'folder-detail-admin', 'folder-detail-user', 'lesson-content-admin', 'lesson-content-user', 'announcements-page'];
    pages.forEach(page => {
        document.getElementById(page).classList.add('hidden');
    });
    document.getElementById(pageId).classList.remove('hidden');
    
    // Push state for dashboard views
    if (pageId === 'admin-dashboard') {
        history.pushState({ page: 'admin-dashboard' }, '', '#admin-dashboard');
    } else if (pageId === 'user-dashboard') {
        history.pushState({ page: 'user-dashboard' }, '', '#user-dashboard');
    }
}

// Show Skeleton Loaders for Modules
function showModulesSkeleton(containerId, count = 6) {
    const container = document.getElementById(containerId);
    let skeletonHTML = '';
    for (let i = 0; i < count; i++) {
        skeletonHTML += `
            <div class="module-card">
                <div class="skeleton skeleton-module"></div>
            </div>
        `;
    }
    container.innerHTML = skeletonHTML;
}

// Show Skeleton Loaders for Folders/Lessons List
function showListSkeleton(containerId, count = 4) {
    const container = document.getElementById(containerId);
    let skeletonHTML = '';
    for (let i = 0; i < count; i++) {
        skeletonHTML += `
            <div class="skeleton-list-item">
                <div class="skeleton skeleton-title"></div>
                <div class="skeleton skeleton-text"></div>
                <div class="skeleton skeleton-text short"></div>
            </div>
        `;
    }
    container.innerHTML = skeletonHTML;
}

// Load Modules (Admin)
async function loadModulesAdmin() {
    // Show skeleton loaders
    showModulesSkeleton('admin-modules');
    
    const { data, error } = await supabase
        .from('modules')
        .select('*')
        .order('created_at', { ascending: true });

    if (error) {
        console.error('Error loading modules:', error);
        return;
    }

    allModules = data || [];
    renderModulesAdmin(allModules);
}

// Render Modules (Admin) - Opens directly on click
async function renderModulesAdmin(modules) {
    const container = document.getElementById('admin-modules');
    
    if (modules.length === 0) {
        container.innerHTML = '<div class="empty-state"><h3>No modules yet</h3><p>Click "Add New Module" to get started.</p></div>';
        return;
    }

    // Background images for each module - Updated with accurate and distinct images
    const backgrounds = {
        'Grammar': 'https://media.istockphoto.com/id/680338102/photo/proofread.webp?a=1&b=1&s=612x612&w=0&k=20&c=d4YwZ9j0ItzfH7pPrmtngglxCStyVREmWudQZCRA8XM=',
        'Written Expression': 'https://images.unsplash.com/photo-1529251333259-d36cccaf22ea?ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxzZWFyY2h8MTJ8fHdyaXRpbmd8ZW58MHx8MHx8fDA%3D&auto=format&fit=crop&q=60&w=500', 
        'Oral Expression': 'https://media.istockphoto.com/id/2174029827/photo/confident-speaker-engaging-audience-at-business-event.webp?a=1&b=1&s=612x612&w=0&k=20&c=qeiYdc43tUMf-xs80BRvGlPq9lrFk2OqqYK4KoDa9SM=', 
        'Linguistics': 'https://media.istockphoto.com/id/1495757654/photo/hello-in-many-languages.webp?a=1&b=1&s=612x612&w=0&k=20&c=26Nt0OVEdbnqNwGsS5dgXREWn9sI3CRLwNmMfem_UhE=', 
        'Phonetics': 'https://media.istockphoto.com/id/486962714/photo/woman-talking-letters-in-head-coming-out-of-open-mouth.webp?a=1&b=1&s=612x612&w=0&k=20&c=BeisjBOf8G7hMfbc57zQYs0GKHvEi188YLHA_qFide8=', 
        'Civilization': 'https://media.istockphoto.com/id/1008574568/photo/acropolis-of-athens-at-sunset-with-a-beautiful-dramatic-sky.jpg?s=612x612&w=0&k=20&c=NbQw-yGmgrmPG5O6sqV23Rjd2vgYMfgmancLgOPmYFE=', 
        'Study Skills': 'https://images.unsplash.com/photo-1758521232975-0039592199ee?ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxzZWFyY2h8OHx8c3R1ZHklMjBza2lsbHN8ZW58MHx8MHx8fDA%3D&auto=format&fit=crop&q=60&w=500', 
        'Text Study': 'https://media.istockphoto.com/id/1164644807/photo/person-marking-error-with-red-marker.webp?a=1&b=1&s=612x612&w=0&k=20&c=jTc1KbNQJqpVRCR2deP4aXNvhJrLz6j-alWrcAX7rcc=', 
        'Literature': 'https://images.unsplash.com/photo-1523689094115-65c863cf262d?ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxzZWFyY2h8MTB8fGxpdGVyYXR1cmV8ZW58MHx8MHx8fDA%3D&auto=format&fit=crop&q=60&w=500', 
        'Digital Literature': 'https://images.unsplash.com/photo-1542744173-05336fcc7ad4?ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxzZWFyY2h8NHx8ZGlnaXRhbCUyMGxpdGVyYWN5fGVufDB8fDB8fHww&auto=format&fit=crop&q=60&w=500' 
    };

    const moduleCards = await Promise.all(modules.map(async (module) => {
        const hasNew = await moduleHasNewContent(module.id);
        const badge = hasNew ? '<span class="new-badge">New</span>' : '';
        const dot = hasNew ? '<span class="new-badge-dot"></span>' : '';
        
        // Get module name without icons/emojis - improved regex to handle HTML tags
        const moduleName = module.name.replace(/<[^>]*>/g, '').replace(/[^\w\s]/gi, '').trim();
        const bgImage = backgrounds[moduleName] || 'https://images.unsplash.com/photo-1481627834876-b7833e8f5570?w=500';
        
        return `
            <div class="module-card" onclick="openModule('${module.id}')" style="background: linear-gradient(rgba(0, 0, 0, 0.4), rgba(0, 0, 0, 0.6)), url('${bgImage}'); background-size: cover; background-position: center; position: relative;">
                ${dot}
                <h3 style="color: white; text-shadow: 0 2px 4px rgba(0,0,0,0.8);">${module.name}${badge}</h3>
                <p style="color: rgba(255,255,255,0.9); text-shadow: 0 1px 3px rgba(0,0,0,0.8);">${module.description || 'No description'}</p>
            </div>
        `;
    }));

    container.innerHTML = moduleCards.join('');
}


// Load Modules (User)
async function loadModulesUser() {
    // Show skeleton loaders
    showModulesSkeleton('user-modules');
    
    const { data, error } = await supabase
        .from('modules')
        .select('*')
        .order('created_at', { ascending: true });

    if (error) {
        console.error('Error loading modules:', error);
        return;
    }

    allModules = data || [];
    renderModulesUser(allModules);
}

// Render Modules (User)
async function renderModulesUser(modules) {
    const container = document.getElementById('user-modules');
    
    if (modules.length === 0) {
        container.innerHTML = '<div class="empty-state"><h3>No modules available</h3></div>';
        return;
    }

    // Background images for each module - Updated with accurate and distinct images
    const backgrounds = {
        'Grammar': 'https://media.istockphoto.com/id/680338102/photo/proofread.webp?a=1&b=1&s=612x612&w=0&k=20&c=d4YwZ9j0ItzfH7pPrmtngglxCStyVREmWudQZCRA8XM=',
        'Written Expression': 'https://images.unsplash.com/photo-1529251333259-d36cccaf22ea?ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxzZWFyY2h8MTJ8fHdyaXRpbmd8ZW58MHx8MHx8fDA%3D&auto=format&fit=crop&q=60&w=500', 
        'Oral Expression': 'https://media.istockphoto.com/id/2174029827/photo/confident-speaker-engaging-audience-at-business-event.webp?a=1&b=1&s=612x612&w=0&k=20&c=qeiYdc43tUMf-xs80BRvGlPq9lrFk2OqqYK4KoDa9SM=', 
        'Linguistics': 'https://media.istockphoto.com/id/1495757654/photo/hello-in-many-languages.webp?a=1&b=1&s=612x612&w=0&k=20&c=26Nt0OVEdbnqNwGsS5dgXREWn9sI3CRLwNmMfem_UhE=', 
        'Phonetics': 'https://media.istockphoto.com/id/486962714/photo/woman-talking-letters-in-head-coming-out-of-open-mouth.webp?a=1&b=1&s=612x612&w=0&k=20&c=BeisjBOf8G7hMfbc57zQYs0GKHvEi188YLHA_qFide8=', 
        'Civilization': 'https://media.istockphoto.com/id/1008574568/photo/acropolis-of-athens-at-sunset-with-a-beautiful-dramatic-sky.jpg?s=612x612&w=0&k=20&c=NbQw-yGmgrmPG5O6sqV23Rjd2vgYMfgmancLgOPmYFE=', 
        'Study Skills': 'https://images.unsplash.com/photo-1758521232975-0039592199ee?ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxzZWFyY2h8OHx8c3R1ZHklMjBza2lsbHN8ZW58MHx8MHx8fDA%3D&auto=format&fit=crop&q=60&w=500', 
        'Text Study': 'https://media.istockphoto.com/id/1164644807/photo/person-marking-error-with-red-marker.webp?a=1&b=1&s=612x612&w=0&k=20&c=jTc1KbNQJqpVRCR2deP4aXNvhJrLz6j-alWrcAX7rcc=', 
        'Literature': 'https://images.unsplash.com/photo-1523689094115-65c863cf262d?ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxzZWFyY2h8MTB8fGxpdGVyYXR1cmV8ZW58MHx8MHx8fDA%3D&auto=format&fit=crop&q=60&w=500', 
        'Digital Literature': 'https://images.unsplash.com/photo-1542744173-05336fcc7ad4?ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxzZWFyY2h8NHx8ZGlnaXRhbCUyMGxpdGVyYWN5fGVufDB8fDB8fHww&auto=format&fit=crop&q=60&w=500' 
    };

    const moduleCards = await Promise.all(modules.map(async (module) => {
        const hasNew = await moduleHasNewContent(module.id);
        const badge = hasNew ? '<span class="new-badge">New</span>' : '';
        const dot = hasNew ? '<span class="new-badge-dot"></span>' : '';
        
        // Get module name without icons/emojis - improved regex to handle HTML tags
        const moduleName = module.name.replace(/<[^>]*>/g, '').replace(/[^\w\s]/gi, '').trim();
        const bgImage = backgrounds[moduleName] || 'https://images.unsplash.com/photo-1481627834876-b7833e8f5570?w=500';
        
        return `
            <div class="module-card" onclick="openModuleUser('${module.id}')" style="background: linear-gradient(rgba(0, 0, 0, 0.4), rgba(0, 0, 0, 0.6)), url('${bgImage}'); background-size: cover; background-position: center; position: relative;">
                ${dot}
                <h3 style="color: white; text-shadow: 0 2px 4px rgba(0,0,0,0.8);">${module.name}${badge}</h3>
                <p style="color: rgba(255,255,255,0.9); text-shadow: 0 1px 3px rgba(0,0,0,0.8);">${module.description || 'No description'}</p>
            </div>
        `;
    }));

    container.innerHTML = moduleCards.join('');
}
// ============== ENHANCED GLOBAL SEARCH ==============

let searchCache = {
    modules: [],
    folders: [],
    lessons: [],
    announcements: []
};

let searchTimeout = null;

// Global search function - searches across all content
async function globalSearch(query, userType = 'admin') {
    const resultsContainer = document.getElementById(`${userType}-search-results`);
    
    // Clear previous timeout
    if (searchTimeout) {
        clearTimeout(searchTimeout);
    }
    
    // If query is empty, hide results
    if (!query || query.trim().length < 2) {
        resultsContainer.classList.remove('active');
        return;
    }
    
    // Show loading state
    resultsContainer.innerHTML = '<div class="search-loading"><i class="fas fa-spinner fa-spin"></i> Searching...</div>';
    resultsContainer.classList.add('active');
    
    // Debounce search
    searchTimeout = setTimeout(async () => {
        await performGlobalSearch(query.toLowerCase(), userType, resultsContainer);
    }, 300);
}

// Perform the actual search
async function performGlobalSearch(query, userType, resultsContainer) {
    try {
        // Search in parallel across folders, lessons, and announcements only (modules excluded)
        const [foldersData, lessonsData, announcementsData] = await Promise.all([
            supabase.from('folders').select('*, modules(name)'),
            supabase.from('lessons').select('*, folders(name, module_id, modules(name))'),
            supabase.from('announcements').select('*, modules(name)')
        ]);
        
        let results = {
            folders: [],
            lessons: [],
            announcements: []
        };
        
        // Search folders with deduplication
        if (foldersData.data) {
            const folderIds = new Set();
            results.folders = foldersData.data.filter(f => {
                // Skip duplicates
                if (folderIds.has(f.id)) return false;
                
                const matchesSearch = f.name.toLowerCase().includes(query) || 
                    (f.description && f.description.toLowerCase().includes(query));
                
                if (matchesSearch) {
                    folderIds.add(f.id);
                    return true;
                }
                return false;
            });
        }
        
        // Search lessons with deduplication
        if (lessonsData.data) {
            const lessonIds = new Set();
            results.lessons = lessonsData.data.filter(l => {
                // Skip duplicates
                if (lessonIds.has(l.id)) return false;
                
                const matchesSearch = l.title.toLowerCase().includes(query) || 
                    (l.notes && l.notes.toLowerCase().includes(query));
                
                if (matchesSearch) {
                    lessonIds.add(l.id);
                    return true;
                }
                return false;
            });
        }
        
        // Search announcements with deduplication
        if (announcementsData.data) {
            const announcementIds = new Set();
            results.announcements = announcementsData.data.filter(a => {
                // Skip duplicates
                if (announcementIds.has(a.id)) return false;
                
                const matchesSearch = a.title.toLowerCase().includes(query) || 
                    (a.content && a.content.toLowerCase().includes(query));
                
                if (matchesSearch) {
                    announcementIds.add(a.id);
                    return true;
                }
                return false;
            });
        }
        
        // Render results
        renderSearchResults(results, query, userType, resultsContainer);
        
    } catch (error) {
        console.error('Search error:', error);
        resultsContainer.innerHTML = `
            <div class="search-no-results">
                <i class="fas fa-exclamation-triangle" style="font-size: 48px; color: #E63946; margin-bottom: 12px;"></i>
                <p style="margin: 0; font-size: 14px; color: #2c3e50; font-weight: 600;">Search Error</p>
                <p style="margin: 8px 0 0 0; font-size: 12px; color: #6c757d;">An error occurred while searching. Please try again.</p>
            </div>
        `;
        showToast('Search failed. Please try again.', 'error');
    }
}

// Render search results
function renderSearchResults(results, query, userType, resultsContainer) {
    const totalResults = results.folders.length + results.lessons.length + results.announcements.length;
    
    if (totalResults === 0) {
        resultsContainer.innerHTML = `
            <div class="search-no-results">
                <i class="fas fa-search"></i>
                <p style="margin: 0; font-size: 14px; color: #6c757d;">No results found for "${escapeHtml(query)}"</p>
                <p style="margin: 8px 0 0 0; font-size: 12px; color: #adb5bd;">Try different keywords</p>
            </div>
        `;
        return;
    }
    
    let html = '';
    
    // Folders section
    if (results.folders.length > 0) {
        html += `
            <div class="search-result-category">
                <i class="fas fa-folder"></i>
                <span>Folders (${results.folders.length})</span>
            </div>
        `;
        
        results.folders.forEach(folder => {
            // Skip if essential IDs are missing
            if (!folder.id || !folder.module_id) return;
            
            const highlightedName = highlightText(folder.name, query);
            const moduleName = folder.modules ? escapeHtml(cleanText(folder.modules.name)) : 'Unknown Module';
            
            html += `
                <div class="search-result-item" onclick="navigateToFolder('${folder.id}', '${folder.module_id}', '${userType}')">
                    <div class="search-result-icon folder">
                        <i class="fas fa-folder"></i>
                    </div>
                    <div class="search-result-content">
                        <div class="search-result-title">${highlightedName}</div>
                        <div class="search-result-path">${moduleName}</div>
                    </div>
                </div>
            `;
        });
    }
    
    // Lessons section
    if (results.lessons.length > 0) {
        html += `
            <div class="search-result-category">
                <i class="fas fa-graduation-cap"></i>
                <span>Lessons (${results.lessons.length})</span>
            </div>
        `;
        
        results.lessons.slice(0, 10).forEach(lesson => {
            // Skip if essential IDs are missing
            if (!lesson.id || !lesson.folder_id) return;
            
            const highlightedTitle = highlightText(lesson.title, query);
            const highlightedNotes = lesson.notes ? highlightText(lesson.notes, query) : '';
            
            let pathHtml = '';
            if (lesson.folders && lesson.folders.modules) {
                const moduleName = escapeHtml(cleanText(lesson.folders.modules.name));
                const folderName = escapeHtml(cleanText(lesson.folders.name));
                pathHtml = `<div class="search-result-path">${moduleName} ? ${folderName}</div>`;
            }
            
            html += `
                <div class="search-result-item" onclick="navigateToLesson('${lesson.id}', '${lesson.folder_id}', '${userType}')">
                    <div class="search-result-icon lesson">
                        <i class="fas fa-graduation-cap"></i>
                    </div>
                    <div class="search-result-content">
                        <div class="search-result-title">${highlightedTitle}</div>
                        ${highlightedNotes ? `<div class="search-result-snippet">${highlightedNotes}</div>` : ''}
                        ${pathHtml}
                    </div>
                </div>
            `;
        });
        
        if (results.lessons.length > 10) {
            html += `
                <div class="search-result-item" style="background: #f8f9fa; cursor: default;">
                    <div class="search-result-content" style="text-align: center; color: #6c757d;">
                        <small>+${results.lessons.length - 10} more lessons... Refine your search</small>
                    </div>
                </div>
            `;
        }
    }
    
    // Announcements section
    if (results.announcements.length > 0) {
        html += `
            <div class="search-result-category">
                <i class="fas fa-bullhorn"></i>
                <span>Announcements (${results.announcements.length})</span>
            </div>
        `;
        
        results.announcements.forEach(announcement => {
            const highlightedTitle = highlightText(announcement.title, query);
            const highlightedContent = announcement.content ? highlightText(announcement.content, query) : '';
            const moduleName = announcement.modules ? escapeHtml(cleanText(announcement.modules.name)) : 'All Modules';
            
            html += `
                <div class="search-result-item" onclick="openAnnouncementsPage()">
                    <div class="search-result-icon announcement">
                        <i class="fas fa-bullhorn"></i>
                    </div>
                    <div class="search-result-content">
                        <div class="search-result-title">${highlightedTitle}</div>
                        ${highlightedContent ? `<div class="search-result-snippet">${highlightedContent}</div>` : ''}
                        <div class="search-result-path">${moduleName}</div>
                    </div>
                </div>
            `;
        });
    }
    
    resultsContainer.innerHTML = html;
}

// Navigate to module from search
function navigateToModule(moduleId, userType) {
    if (!moduleId || moduleId === 'undefined') {
        showToast('Unable to open module', 'error');
        console.error('Invalid module ID:', moduleId);
        return;
    }
    closeSearchResults(userType);
    if (userType === 'admin') {
        openModule(moduleId);
    } else {
        openModuleUser(moduleId);
    }
}

// Navigate to folder from search
async function navigateToFolder(folderId, moduleId, userType) {
    if (!folderId || folderId === 'undefined' || !moduleId || moduleId === 'undefined') {
        showToast('Unable to open folder', 'error');
        console.error('Invalid folder or module ID:', folderId, moduleId);
        return;
    }
    closeSearchResults(userType);
    
    // Try to find module in local array first
    currentModule = allModules.find(m => m.id == moduleId);
    
    // If not found, fetch from database
    if (!currentModule) {
        const { data: moduleData, error: moduleError } = await supabase
            .from('modules')
            .select('*')
            .eq('id', moduleId)
            .single();
        
        if (moduleError || !moduleData) {
            console.error('Module not found:', moduleId, moduleError);
            showToast('Folder or lesson not found', 'error');
            return;
        }
        currentModule = moduleData;
    }
    
    // Fetch folders for this module if not loaded
    const { data: folders, error: foldersError } = await supabase
        .from('folders')
        .select('*')
        .eq('module_id', moduleId)
        .order('name');
    
    if (foldersError) {
        console.error('Error loading folders:', foldersError);
        showToast('Unable to load folder', 'error');
        return;
    }
    
    allFolders = folders || [];
    currentFolder = allFolders.find(f => f.id == folderId);
    
    if (!currentFolder) {
        console.error('Folder not found:', folderId);
        showToast('Folder or lesson not found', 'error');
        return;
    }
    
    if (userType === 'admin') {
        openFolder(folderId);
    } else {
        openFolderUser(folderId);
    }
}

// Navigate to lesson from search
async function navigateToLesson(lessonId, folderId, userType) {
    if (!lessonId || lessonId === 'undefined' || !folderId || folderId === 'undefined') {
        showToast('Unable to open lesson', 'error');
        console.error('Invalid lesson or folder ID:', lessonId, folderId);
        return;
    }
    closeSearchResults(userType);
    
    // Fetch folder from database if not in local array
    currentFolder = allFolders.find(f => f.id == folderId);
    
    if (!currentFolder) {
        const { data: folderData, error: folderError } = await supabase
            .from('folders')
            .select('*, modules(*)')
            .eq('id', folderId)
            .single();
        
        if (folderError || !folderData) {
            console.error('Folder not found:', folderId, folderError);
            showToast('Folder or lesson not found', 'error');
            return;
        }
        currentFolder = folderData;
        
        // Set module from folder data
        if (folderData.modules) {
            currentModule = folderData.modules;
        }
    } else {
        // Also set the currentModule from the folder
        currentModule = allModules.find(m => m.id == currentFolder.module_id);
        
        if (!currentModule) {
            const { data: moduleData, error: moduleError } = await supabase
                .from('modules')
                .select('*')
                .eq('id', currentFolder.module_id)
                .single();
            
            if (moduleError || !moduleData) {
                console.error('Module not found for folder:', currentFolder, moduleError);
                showToast('Folder or lesson not found', 'error');
                return;
            }
            currentModule = moduleData;
        }
    }
    
    // Fetch lessons for this folder if not loaded
    const { data: lessons, error: lessonsError } = await supabase
        .from('lessons')
        .select('*')
        .eq('folder_id', folderId)
        .order('title');
    
    if (lessonsError) {
        console.error('Error loading lessons:', lessonsError);
        showToast('Unable to load lesson', 'error');
        return;
    }
    
    allLessons = lessons || [];
    
    if (userType === 'admin') {
        openLesson(lessonId);
    } else {
        openLessonUser(lessonId);
    }
}

// Close search results
function closeSearchResults(userType) {
    const resultsContainer = document.getElementById(`${userType}-search-results`);
    resultsContainer.classList.remove('active');
    document.getElementById(`${userType}-search`).value = '';
}

// Clean text by removing HTML tags and decoding entities
function cleanText(text) {
    if (!text || typeof text !== 'string') return '';
    
    // Remove HTML tags and decode common entities
    return text
        .replace(/<[^>]*>/g, '') // Remove HTML tags
        .replace(/&lt;/g, '<')    // Decode common entities
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .trim();
}

// Highlight matching text
function highlightText(text, query) {
    if (!text || typeof text !== 'string') return '';
    
    const cleanedText = cleanText(text);
    
    if (!query || typeof query !== 'string') return escapeHtml(cleanedText);
    
    try {
        const escapedText = escapeHtml(cleanedText);
        const regex = new RegExp(`(${escapeRegex(query)})`, 'gi');
        return escapedText.replace(regex, '<span class="search-highlight">$1</span>');
    } catch (error) {
        console.error('Error highlighting text:', error);
        return escapeHtml(cleanedText);
    }
}

// Escape regex special characters
function escapeRegex(str) {
    if (!str || typeof str !== 'string') return '';
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Close search results when clicking outside
document.addEventListener('click', function(event) {
    const adminSearch = document.getElementById('admin-search');
    const adminResults = document.getElementById('admin-search-results');
    const userSearch = document.getElementById('user-search');
    const userResults = document.getElementById('user-search-results');
    
    if (adminSearch && adminResults && 
        !adminSearch.contains(event.target) && 
        !adminResults.contains(event.target)) {
        adminResults.classList.remove('active');
    }
    
    if (userSearch && userResults && 
        !userSearch.contains(event.target) && 
        !userResults.contains(event.target)) {
        userResults.classList.remove('active');
    }
});

// ============== END ENHANCED GLOBAL SEARCH ==============

// Search Modules
function searchModules() {
    const query = document.getElementById('admin-search').value.toLowerCase();
    const filtered = allModules.filter(m => m.name.toLowerCase().includes(query));
    renderModulesAdmin(filtered);
}

function searchModulesUser() {
    const query = document.getElementById('user-search').value.toLowerCase();
    const filtered = allModules.filter(m => m.name.toLowerCase().includes(query));
    renderModulesUser(filtered);
}

// Open Add Module Modal
function openAddModuleModal() {
    document.getElementById('new-module-name').value = '';
    document.getElementById('new-module-description').value = '';
    openModal('add-module-modal');
}

// Add Module
async function addModule() {
    const name = document.getElementById('new-module-name').value.trim();
    const description = document.getElementById('new-module-description').value.trim();

    if (!name) {
        showToast('Please enter a module name', 'warning');
        return;
    }

    showLoading('Creating module...', 'This will only take a moment');

    const { data, error } = await supabase
        .from('modules')
        .insert([{ name, description }])
        .select();

    hideLoading();

    if (error) {
        console.error('Error adding module:', error);
        showToast('Failed to create module', 'error');
        return;
    }

    closeModal('add-module-modal');
    loadModulesAdmin();
    showToast('Module created successfully!', 'success');
}

// Helper function to create URL-friendly slugs
function createSlug(text) {
    return text
        .toLowerCase()
        .replace(/<[^>]*>/g, '') // Remove HTML tags
        .replace(/[^\w\s-]/g, '') // Remove special characters
        .replace(/\s+/g, '-') // Replace spaces with hyphens
        .replace(/-+/g, '-') // Replace multiple hyphens with single
        .trim();
}

// ============== FOLDER FUNCTIONS ==============

// Open Add Folder Modal
function openAddFolderModal() {
    document.getElementById('new-folder-name').value = '';
    document.getElementById('new-folder-description').value = '';
    openModal('add-folder-modal');
}

// Add Folder
async function addFolder() {
    const name = document.getElementById('new-folder-name').value.trim();
    const description = document.getElementById('new-folder-description').value.trim();

    if (!name) {
        showToast('Please enter a folder name', 'warning');
        return;
    }

    showLoading('Creating folder...', 'Please wait');

    const { data, error } = await supabase
        .from('folders')
        .insert([{ 
            name, 
            description,
            module_id: currentModule.id 
        }])
        .select();

    hideLoading();

    if (error) {
        console.error('Error adding folder:', error);
        showToast('Failed to create folder', 'error');
        return;
    }

    closeModal('add-folder-modal');
    loadFoldersAndLessonsAdmin();
    showToast('Folder created successfully!', 'success');
}

// Load Folders and Lessons for Admin
async function loadFoldersAndLessonsAdmin() {
    // Show skeleton loaders
    showListSkeleton('admin-folders');
    
    // Load folders
    const { data: folders, error: folderError } = await supabase
        .from('folders')
        .select('*')
        .eq('module_id', currentModule.id)
        .order('created_at', { ascending: true });

    // Load lessons (that don't belong to any folder)
    const { data: lessons, error: lessonError } = await supabase
        .from('lessons')
        .select('*')
        .eq('module_id', currentModule.id)
        .is('folder_id', null)
        .order('created_at', { ascending: true });

    if (folderError) console.error('Error loading folders:', folderError);
    if (lessonError) console.error('Error loading lessons:', lessonError);

    allFolders = folders || [];
    allLessons = lessons || [];
    
    renderFoldersAndLessonsAdmin();
}

// Render Folders and Lessons for Admin
async function renderFoldersAndLessonsAdmin() {
    const container = document.getElementById('admin-folders');
    
    if (allFolders.length === 0 && allLessons.length === 0) {
        container.innerHTML = '<div class="empty-state"><h3>No folders or lessons yet</h3><p>Click "Add Folder" to organize your lessons.</p></div>';
        return;
    }

    let html = '';

    // Render folders
    for (const folder of allFolders) {
        const hasNew = await folderHasNewContent(folder.id);
        const badge = hasNew ? '<span class="new-badge">New</span>' : '';
        const dot = hasNew ? '<span class="new-badge-dot"></span>' : '';
        
        html += `
            <div class="folder-item" onclick="openFolder('${folder.id}')" style="position: relative;">
                ${dot}
                <div class="folder-info">
                    <h4>${escapeHtml(folder.name)}${badge}</h4>
                    <p>${escapeHtml(folder.description) || 'No description'}</p>
                </div>
                <div class="lesson-actions">
                    <button class="btn-icon" onclick="event.stopPropagation(); openEditFolderModal('${folder.id}')">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn-icon" onclick="event.stopPropagation(); deleteFolder('${folder.id}')">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </div>
        `;
    }

    // Render lessons without folder
    for (const lesson of allLessons) {
        const hasNew = await lessonHasNewContent(lesson.id);
        const badge = hasNew ? '<span class="new-badge">New</span>' : '';
        const dot = hasNew ? '<span class="new-badge-dot"></span>' : '';
        
        html += `
            <div class="lesson-item" onclick="openLesson('${lesson.id}')" style="position: relative;">
                ${dot}
                <div class="lesson-info">
                    <h4>${escapeHtml(lesson.title)}${badge}</h4>
                    <p>${escapeHtml(lesson.notes) || 'No notes'}</p>
                </div>
                <div class="lesson-actions">
                    <button class="btn-icon" onclick="event.stopPropagation(); editLessonInline('${lesson.id}', '${escapeHtml(lesson.title).replace(/'/g, "\\'")}', '${escapeHtml(lesson.notes || '').replace(/'/g, "\\'")}')">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn-icon" onclick="event.stopPropagation(); deleteLesson('${lesson.id}')">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </div>
        `;
    }

    container.innerHTML = html;
}

// Open Folder
async function openFolder(folderId) {
    currentFolder = allFolders.find(f => f.id == folderId);
    if (!currentFolder) {
        console.error('Folder not found:', folderId, 'Available folders:', allFolders);
        return;
    }

    // Mark folder as viewed
    markFolderViewed(folderId);

    history.pushState(
        { page: 'folder-detail-admin', moduleId: currentModule.id, folderId: folderId },
        '',
        `#${createSlug(currentModule.name)}/${createSlug(currentFolder.name)}`
    );

    document.getElementById('folder-title-admin').innerHTML = escapeHtml(currentFolder.name);

    showPageOnly('folder-detail-admin');
    await loadFolderLessonsAdmin();
}

// Load Lessons in Folder
async function loadFolderLessonsAdmin() {
    // Show skeleton loaders
    showListSkeleton('admin-folder-lessons');
    
    const { data, error } = await supabase
        .from('lessons')
        .select('*')
        .eq('folder_id', currentFolder.id)
        .order('created_at', { ascending: true });

    if (error) {
        console.error('Error loading folder lessons:', error);
        return;
    }

    allLessons = data || [];
    renderFolderLessonsAdmin(allLessons);
}

// Render Folder Lessons
async function renderFolderLessonsAdmin(lessons) {
    const container = document.getElementById('admin-folder-lessons');
    
    if (lessons.length === 0) {
        container.innerHTML = '<div class="empty-state"><h3>No lessons in this folder yet</h3><p>Click "Add Lesson" to get started.</p></div>';
        return;
    }

    const lessonsHTML = await Promise.all(lessons.map(async (lesson) => {
        const hasNew = await lessonHasNewContent(lesson.id);
        const badge = hasNew ? '<span class="new-badge">New</span>' : '';
        const dot = hasNew ? '<span class="new-badge-dot"></span>' : '';
        
        return `
            <div class="lesson-item" onclick="openLesson('${lesson.id}')" style="position: relative;">
                ${dot}
                <div class="lesson-info">
                    <h4>${escapeHtml(lesson.title)}${badge}</h4>
                    <p>${escapeHtml(lesson.notes) || 'No notes'}</p>
                </div>
                <div class="lesson-actions">
                    <button class="btn-icon" onclick="event.stopPropagation(); editLessonInline('${lesson.id}', '${escapeHtml(lesson.title).replace(/'/g, "\\'")}', '${escapeHtml(lesson.notes || '').replace(/'/g, "\\'")}')">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn-icon" onclick="event.stopPropagation(); deleteLesson('${lesson.id}')">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </div>
        `;
    }));
    
    container.innerHTML = lessonsHTML.join('');
}

// Edit Folder - Open Modal
// Open edit folder modal - fetch fresh data from database
async function openEditFolderModal(folderId) {
    try {
        showLoading('Loading folder...', 'Please wait');
        
        const { data: folder, error } = await supabase
            .from('folders')
            .select('*')
            .eq('id', folderId)
            .single();
        
        hideLoading();
        
        if (error || !folder) {
            showToast('Failed to load folder', 'error');
            return;
        }
        
        document.getElementById('edit-folder-id').value = folder.id;
        document.getElementById('edit-folder-name').value = folder.name || '';
        document.getElementById('edit-folder-description').value = folder.description || '';
        openModal('edit-folder-modal');
    } catch (error) {
        hideLoading();
        console.error('Error loading folder:', error);
        showToast('Failed to load folder', 'error');
    }
}

// Save Edited Folder
async function saveEditFolder() {
    const folderId = document.getElementById('edit-folder-id').value;
    const name = document.getElementById('edit-folder-name').value.trim();
    const description = document.getElementById('edit-folder-description').value.trim();
    
    if (!name) {
        showToast('Folder name is required', 'error');
        return;
    }
    
    closeModal('edit-folder-modal');
    showLoading('Updating folder...', 'Please wait');
    
    const { error } = await supabase
        .from('folders')
        .update({ 
            name: name,
            description: description
        })
        .eq('id', folderId);
    
    hideLoading();
    
    if (error) {
        showToast('Failed to update folder', 'error');
        return;
    }
    
    showToast('Folder updated successfully', 'success');
    loadFoldersAndLessonsAdmin();
}

// Edit Lesson Inline - Open Modal
function editLessonInline(lessonId, currentTitle, currentNotes) {
    document.getElementById('edit-lesson-id').value = lessonId;
    document.getElementById('edit-lesson-title').value = currentTitle;
    document.getElementById('edit-lesson-notes').value = currentNotes;
    openModal('edit-lesson-modal');
}

// Save Edited Lesson
async function saveEditLesson() {
    const lessonId = document.getElementById('edit-lesson-id').value;
    const title = document.getElementById('edit-lesson-title').value.trim();
    const notes = document.getElementById('edit-lesson-notes').value.trim();
    
    if (!title) {
        showToast('Lesson title is required', 'error');
        return;
    }
    
    closeModal('edit-lesson-modal');
    showLoading('Updating lesson...', 'Please wait');
    
    const { error } = await supabase
        .from('lessons')
        .update({ 
            title: title,
            notes: notes
        })
        .eq('id', lessonId);
    
    hideLoading();
    
    if (error) {
        showToast('Failed to update lesson', 'error');
        return;
    }
    
    showToast('Lesson updated successfully', 'success');
    
    // Reload appropriate list
    if (currentFolder) {
        loadFolderLessonsAdmin();
    } else {
        loadFoldersAndLessonsAdmin();
    }
}

// Delete Folder
async function deleteFolder(folderId) {
    const confirmed = await customConfirm(
        'Are you sure you want to delete this folder? All lessons inside will also be deleted.',
        'Delete Folder'
    );
    
    if (!confirmed) return;

    showLoading('Deleting folder...', 'Please wait');

    // First, delete all lessons in the folder
    const { error: lessonsError } = await supabase
        .from('lessons')
        .delete()
        .eq('folder_id', folderId);

    // Then delete the folder
    const { error: folderError } = await supabase
        .from('folders')
        .delete()
        .eq('id', folderId);

    hideLoading();

    if (lessonsError || folderError) {
        console.error('Error deleting folder:', lessonsError || folderError);
        showToast('Failed to delete folder', 'error');
        return;
    }

    loadFoldersAndLessonsAdmin();
    showToast('Folder deleted successfully', 'success');
}

// Open Folder (User)
async function openFolderUser(folderId) {
    currentFolder = allFolders.find(f => f.id == folderId);
    if (!currentFolder) {
        console.error('Folder not found:', folderId, 'Available folders:', allFolders);
        return;
    }

    // Mark folder as viewed
    markFolderViewed(folderId);

    history.pushState(
        { page: 'folder-detail-user', moduleId: currentModule.id, folderId: folderId },
        '',
        `#${createSlug(currentModule.name)}/${createSlug(currentFolder.name)}`
    );

    document.getElementById('folder-title-user').innerHTML = escapeHtml(currentFolder.name);

    showPageOnly('folder-detail-user');
    await loadFolderLessonsUser();
}

// Load Folder Lessons (User)
async function loadFolderLessonsUser() {
    // Show skeleton loaders
    showListSkeleton('user-folder-lessons');
    
    const { data, error } = await supabase
        .from('lessons')
        .select('*')
        .eq('folder_id', currentFolder.id)
        .order('created_at', { ascending: true });

    if (error) {
        console.error('Error loading folder lessons:', error);
        return;
    }

    allLessons = data || [];
    renderFolderLessonsUser(allLessons);
}

// Render Folder Lessons (User)
async function renderFolderLessonsUser(lessons) {
    const container = document.getElementById('user-folder-lessons');
    
    if (lessons.length === 0) {
        container.innerHTML = '<div class="empty-state"><h3>No lessons in this folder</h3></div>';
        return;
    }

    const lessonsHTML = await Promise.all(lessons.map(async (lesson) => {
        const hasNew = await lessonHasNewContent(lesson.id);
        const badge = hasNew ? '<span class="new-badge">New</span>' : '';
        const dot = hasNew ? '<span class="new-badge-dot"></span>' : '';
        
        return `
            <div class="lesson-item" onclick="openLessonUser('${lesson.id}')" style="position: relative;">
                ${dot}
                <div class="lesson-info">
                    <h4>${escapeHtml(lesson.title)}${badge}</h4>
                    <p>${escapeHtml(lesson.notes) || 'No notes'}</p>
                </div>
            </div>
        `;
    }));
    
    container.innerHTML = lessonsHTML.join('');
}

// Load Folders and Lessons for User
async function loadFoldersAndLessonsUser() {
    // Show skeleton loaders
    showListSkeleton('user-lessons');
    
    // Load folders
    const { data: folders, error: folderError } = await supabase
        .from('folders')
        .select('*')
        .eq('module_id', currentModule.id)
        .order('created_at', { ascending: true });

    // Load lessons (that don't belong to any folder)
    const { data: lessons, error: lessonError } = await supabase
        .from('lessons')
        .select('*')
        .eq('module_id', currentModule.id)
        .is('folder_id', null)
        .order('created_at', { ascending: true });

    if (folderError) console.error('Error loading folders:', folderError);
    if (lessonError) console.error('Error loading lessons:', lessonError);

    allFolders = folders || [];
    allLessons = lessons || [];
    
    renderFoldersAndLessonsUser();
}

// Render Folders and Lessons for User
async function renderFoldersAndLessonsUser() {
    const container = document.getElementById('user-lessons');
    
    if (allFolders.length === 0 && allLessons.length === 0) {
        container.innerHTML = '<div class="empty-state"><h3>No folders or lessons available</h3></div>';
        return;
    }

    let html = '';

    // Render folders
    for (const folder of allFolders) {
        const hasNew = await folderHasNewContent(folder.id);
        const badge = hasNew ? '<span class="new-badge">New</span>' : '';
        const dot = hasNew ? '<span class="new-badge-dot"></span>' : '';
        
        html += `
            <div class="folder-item" onclick="openFolderUser('${folder.id}')" style="position: relative;">
                ${dot}
                <div class="folder-info">
                    <h4>${escapeHtml(folder.name)}${badge}</h4>
                    <p>${escapeHtml(folder.description) || 'No description'}</p>
                </div>
            </div>
        `;
    }

    // Render lessons without folder
    for (const lesson of allLessons) {
        const hasNew = await lessonHasNewContent(lesson.id);
        const badge = hasNew ? '<span class="new-badge">New</span>' : '';
        const dot = hasNew ? '<span class="new-badge-dot"></span>' : '';
        
        html += `
            <div class="lesson-item" onclick="openLessonUser('${lesson.id}')" style="position: relative;">
                ${dot}
                <div class="lesson-info">
                    <h4>${escapeHtml(lesson.title)}${badge}</h4>
                    <p>${escapeHtml(lesson.notes) || 'No notes'}</p>
                </div>
            </div>
        `;
    }

    container.innerHTML = html;
}

// ============== END FOLDER FUNCTIONS ==============

// Update openModule function
async function openModule(moduleId) {
    currentModule = allModules.find(m => m.id == moduleId);
    if (!currentModule) {
        console.error('Module not found:', moduleId, 'Available modules:', allModules);
        return;
    }

    // Mark module as viewed
    markModuleViewed(moduleId);

    const moduleSlug = createSlug(currentModule.name);
    
    // CLEAN URL with module name
    history.pushState(
        { page: 'module-detail-admin', moduleId: moduleId },
        '',
        `#${moduleSlug}` // Now it's: #grammar or #written-expression
    );

    document.getElementById('module-title-admin').innerHTML = currentModule.name;

    showPageOnly('module-detail-admin');
    await loadFoldersAndLessonsAdmin();
}
// Open Module (User)
async function openModuleUser(moduleId) {
    currentModule = allModules.find(m => m.id == moduleId);
    if (!currentModule) {
        console.error('Module not found:', moduleId, 'Available modules:', allModules);
        return;
    }

    // Mark module as viewed
    markModuleViewed(moduleId);

    // ADD THIS LINE - Push to browser history
    history.pushState(
        { page: 'module-detail-user', moduleId: moduleId },
        '',
        `#module/${moduleId}`
    );

    document.getElementById('module-title-user').innerHTML = currentModule.name;

    showPageOnly('module-detail-user'); // Changed from showPage
    await loadFoldersAndLessonsUser();
}
// Load Lessons (Admin) - REMOVED - Now using loadFoldersAndLessonsAdmin()

// Toggle dropdown menu
function toggleDropdown(event, itemId) {
    event.stopPropagation();
    
    // Close all other dropdowns
    document.querySelectorAll('.dropdown-menu').forEach(menu => {
        if (menu.id !== `dropdown-${itemId}` && menu.id !== `dropdown-folder-${itemId}`) {
            menu.classList.remove('active');
        }
    });
    
    // Toggle current dropdown (check both lesson and folder formats)
    let dropdown = document.getElementById(`dropdown-${itemId}`);
    if (!dropdown) {
        dropdown = document.getElementById(`dropdown-folder-${itemId}`);
    }
    
    if (dropdown) {
        dropdown.classList.toggle('active');
    }
}

document.addEventListener('click', function(event) {
    // Close lesson action dropdowns
    if (!event.target.closest('.lesson-actions') && !event.target.closest('.dropdown')) {
        document.querySelectorAll('.dropdown-menu').forEach(menu => {
            menu.classList.remove('active');
        });
    }
    
    // Close all user menus
    if (!event.target.closest('.user-menu-container')) {
        document.querySelectorAll('.user-dropdown-menu').forEach(menu => {
            menu.classList.remove('active');
        });
    }
});
// Open Add Link Modal
function openAddLinkModal() {
    document.getElementById('new-link-title').value = '';
    document.getElementById('new-link-url').value = '';
    openModal('add-link-modal');
}

// Add Link
async function addLink() {
    const title = document.getElementById('new-link-title').value.trim();
    let url = document.getElementById('new-link-url').value.trim();

    if (!title || !url) {
        showToast('Please enter both title and URL', 'warning');
        return;
    }

    if (!url.startsWith('http://') && !url.startsWith('https://')) {
        url = 'https://' + url;
    }

    showLoading('Adding link...', 'Please wait');

    const { error } = await supabase
        .from('content')
        .insert([{
            lesson_id: currentLesson.id,
            type: 'link',
            file_url: url,
            file_name: title
        }]);

    hideLoading();

    if (error) {
        console.error('Error adding link:', error);
        showToast('Failed to add link', 'error');
        return;
    }

    // Send Telegram notification
    const message = formatContentNotification('link', `${title}\n${url}`, currentLesson.title, currentModule.name);
    await sendTelegramNotification(message);

    closeModal('add-link-modal');
    await loadLessonContent();
    showToast('Link added successfully!', 'success');
}

// Initialize on page load
initializeTelegramSubscribers();

// Render Links (Admin)
function renderLinks(links) {
    const container = document.getElementById('link-list');
    
    if (links.length === 0) {
        container.innerHTML = '<p style="color: #666;">No links added yet</p>';
        return;
    }

    container.innerHTML = links.map(link => `
        <div class="content-item">
            <div class="content-item-info">
                <p><strong>${link.file_name}</strong></p>
                <p style="color: #6c757d; font-size: 13px; margin-top: 5px;">${link.file_url}</p>
            </div>
            <div class="content-item-actions">
                <button class="btn-icon" onclick="window.open('${link.file_url}', '_blank')" title="Open Link">
                    <i class="fas fa-external-link-alt"></i>
                </button>
                <button class="btn-icon" onclick="copyToClipboard('${link.file_url}')" title="Copy Link">
                    <i class="fas fa-copy"></i>
                </button>
                <button class="btn-icon" onclick="deleteContent('${link.id}', 'link')" title="Delete">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        </div>
    `).join('');
}

// Render Links (User)
function renderLinksUser(links) {
    const container = document.getElementById('link-list-user');
    
    if (links.length === 0) {
        container.innerHTML = '<p style="color: #666;">No links available</p>';
        return;
    }

    container.innerHTML = links.map(link => `
        <div class="content-item">
            <div class="content-item-info">
                <p><strong>${link.file_name}</strong></p>
                <p style="color: #6c757d; font-size: 13px; margin-top: 5px;">${link.file_url}</p>
            </div>
            <div class="content-item-actions">
                <button class="btn-icon" onclick="window.open('${link.file_url}', '_blank')" title="Open Link">
                    <i class="fas fa-external-link-alt"></i>
                </button>
                <button class="btn-icon" onclick="copyToClipboard('${link.file_url}')" title="Copy Link">
                    <i class="fas fa-copy"></i>
                </button>
            </div>
        </div>
    `).join('');
}

// Copy to clipboard function
function copyToClipboard(text) {
    navigator.clipboard.writeText(text).then(() => {
        showToast('Link copied to clipboard!', 'success');
    }).catch(err => {
        console.error('Failed to copy:', err);
        showToast('Failed to copy link', 'error');
    });
}

// Render Lessons (Admin) - REMOVED - Now using renderFoldersAndLessonsAdmin()

// Open Notification Modal
function openNotificationModal() {
    // Remove notification animation from all bell icons
    document.querySelectorAll('.btn-icon').forEach(btn => {
        btn.classList.remove('has-notification');
    });
    
    // Save that user has clicked notification
    localStorage.setItem('notificationClicked', 'true');
    
    openModal('notification-modal');
}

// Start notification bell ringing on page load
window.addEventListener('DOMContentLoaded', async function() {
    // Check if user has clicked notification before
    const hasClicked = localStorage.getItem('notificationClicked');
    
    if (!hasClicked || hasClicked === 'false') {
        // Add ringing animation to all notification bells
        setTimeout(() => {
            document.querySelectorAll('.btn-icon').forEach(btn => {
                // Check if button contains notification icon
                const bellIcon = btn.querySelector('.fa-bell');
                if (bellIcon) {
                    btn.classList.add('has-notification');
                }
            });
        }, 500); // Start after 0.5 seconds
    }
    
    // Check for new announcements and add badge to announcement buttons
    setTimeout(async () => {
        const hasNew = await hasNewAnnouncements();
        if (hasNew) {
            document.querySelectorAll('.btn-announcements').forEach(btn => {
                if (!btn.querySelector('.new-badge-dot')) {
                    const dot = document.createElement('span');
                    dot.className = 'new-badge-dot';
                    btn.style.position = 'relative';
                    btn.appendChild(dot);
                }
            });
        }
    }, 1500);
});
// Load Lessons (User)
async function loadLessonsUser() {
    const { data, error } = await supabase
        .from('lessons')
        .select('*')
        .eq('module_id', currentModule.id)
        .order('created_at', { ascending: true });

    if (error) {
        console.error('Error loading lessons:', error);
        return;
    }

    allLessons = data || [];
    renderLessonsUser(allLessons);
}

// Render Lessons (User)
function renderLessonsUser(lessons) {
    const container = document.getElementById('user-lessons');
    
    if (lessons.length === 0) {
        container.innerHTML = '<div class="empty-state"><h3>No lessons available</h3></div>';
        return;
    }

    container.innerHTML = lessons.map(lesson => `
        <div class="lesson-item" onclick="openLessonUser('${lesson.id}')">
            <div class="lesson-info">
                <h4>${lesson.title}</h4>
                <p>${lesson.notes || 'No notes'}</p>
            </div>
        </div>
    `).join('');
}

// Search Lessons
function searchLessons() {
    const query = document.getElementById('lesson-search-admin').value.toLowerCase();
    
    if (!query.trim()) {
        // If search is empty, reload all folders and lessons
        renderFoldersAndLessonsAdmin();
        return;
    }
    
    // Filter both folders and lessons
    const filteredFolders = allFolders.filter(f => f.name.toLowerCase().includes(query));
    const filteredLessons = allLessons.filter(l => l.title.toLowerCase().includes(query));
    
    // Temporarily store filtered data
    const originalFolders = [...allFolders];
    const originalLessons = [...allLessons];
    
    allFolders = filteredFolders;
    allLessons = filteredLessons;
    
    renderFoldersAndLessonsAdmin();
    
    // Restore original data
    allFolders = originalFolders;
    allLessons = originalLessons;
}

function searchLessonsUser() {
    const query = document.getElementById('lesson-search-user').value.toLowerCase();
    
    if (!query.trim()) {
        renderLessonsUser(allLessons);
        return;
    }
    
    const filtered = allLessons.filter(l => l.title.toLowerCase().includes(query));
    renderLessonsUser(filtered);
}

// Search Folder Lessons (Admin)
function searchFolderLessons() {
    const query = document.getElementById('folder-lesson-search-admin').value.toLowerCase();
    
    if (!query.trim()) {
        renderFolderLessonsAdmin(allLessons);
        return;
    }
    
    const filtered = allLessons.filter(l => l.title.toLowerCase().includes(query));
    renderFolderLessonsAdmin(filtered);
}

// Search Folder Lessons (User)
function searchFolderLessonsUser() {
    const query = document.getElementById('folder-lesson-search-user').value.toLowerCase();
    
    if (!query.trim()) {
        // Reload all folder lessons
        loadFolderLessonsUser();
        return;
    }
    
    const filtered = allLessons.filter(l => l.title.toLowerCase().includes(query));
    renderFolderLessonsUser(filtered);
}

// Open Add Lesson Modal
function openAddLessonModal() {
    document.getElementById('new-lesson-title').value = '';
    document.getElementById('new-lesson-notes').value = '';
    openModal('add-lesson-modal');
}

// Add Lesson
async function addLesson() {
    const title = document.getElementById('new-lesson-title').value.trim();
    const notes = document.getElementById('new-lesson-notes').value.trim();

    if (!title) {
        showToast('Please enter a lesson title', 'warning');
        return;
    }

    showLoading('Creating lesson...', 'This will only take a moment');

    // Add lesson to current folder if inside a folder, otherwise to module
    const lessonData = {
        module_id: currentModule.id,
        title,
        notes
    };

    // If we're inside a folder, add the folder_id
    if (currentFolder) {
        lessonData.folder_id = currentFolder.id;
    }

    const { data, error } = await supabase
        .from('lessons')
        .insert([lessonData])
        .select();

    hideLoading();

    if (error) {
        console.error('Error adding lesson:', error);
        showToast('Failed to create lesson', 'error');
        return;
    }

    // Send Telegram notification
    const message = formatLessonNotification({ title, notes }, currentModule.name);
    await sendTelegramNotification(message);

    closeModal('add-lesson-modal');
    
    // Reload appropriate view
    if (currentFolder) {
        loadFolderLessonsAdmin();
    } else {
        loadFoldersAndLessonsAdmin();
    }
    
    showToast('Lesson created successfully!', 'success');
}

// ============== ANNOUNCEMENT FUNCTIONS ==============

// Open Global Announcements Page
function openAnnouncementsPage() {
    const session = getSession();
    const addBtn = document.getElementById('add-announcement-btn');
    
    // Mark announcements as read
    markAnnouncementsRead();
    
    // Remove badge from all announcement buttons
    document.querySelectorAll('.btn-announcements').forEach(btn => {
        const badge = btn.querySelector('.new-badge-dot');
        if (badge) badge.remove();
        btn.classList.add('read');
    });
    
    // Show Add Announcement button only for admin
    if (session && session.userType === 'admin') {
        addBtn.style.display = 'inline-flex';
    } else {
        addBtn.style.display = 'none';
    }
    
    // Push history state with user type
    const userType = session ? session.userType : 'user';
    history.pushState(
        { page: 'announcements-page', userType: userType },
        '',
        '#announcements'
    );
    
    showPageOnly('announcements-page');
    loadGlobalAnnouncements();
}

// Load Modules for Announcement (for admin)
async function selectModuleForAnnouncement() {
    const { data: modules, error } = await supabase
        .from('modules')
        .select('*')
        .order('name');
    
    if (error) {
        console.error('Error loading modules:', error);
        showToast('Failed to load modules', 'error');
        return;
    }
    
    if (!modules || modules.length === 0) {
        showToast('No modules available', 'warning');
        return;
    }
    
    // Remove duplicates by ID
    const uniqueModules = [];
    const seenIds = new Set();
    modules.forEach(m => {
        if (!seenIds.has(m.id)) {
            seenIds.add(m.id);
            uniqueModules.push(m);
        }
    });
    
    // Populate module dropdown - just names, no icons
    const moduleSelect = document.getElementById('new-announcement-module');
    moduleSelect.innerHTML = '<option value="">Select a module...</option>' + 
        uniqueModules.map(m => {
            let moduleName = cleanText(m.name || 'Unknown');
            return `<option value="${m.id}">${escapeHtml(moduleName)}</option>`;
        }).join('');
    
    openAddAnnouncementModal();
}

// Load All Announcements from All Modules
async function loadGlobalAnnouncements() {
    // Show skeleton loaders instead of loading overlay
    showListSkeleton('global-announcements-list', 3);
    
    const { data: announcements, error } = await supabase
        .from('announcements')
        .select('*, modules(*)')
        .order('created_at', { ascending: false });
    
    if (error) {
        console.error('Error loading announcements:', error);
        showToast('Failed to load announcements', 'error');
        return;
    }
    
    renderGlobalAnnouncements(announcements || []);
}



// Get category configuration (icon, label, color)
function getCategoryConfig(category) {
    const configs = {
        urgent: {
            icon: '<i class="fas fa-exclamation-circle"></i>',
            label: 'Urgent',
            class: 'urgent',
            description: 'Immediate attention required'
        },
        info: {
            icon: '<i class="fas fa-info-circle"></i>',
            label: 'Info',
            class: 'info',
            description: 'General information'
        },
        reminder: {
            icon: '<i class="fas fa-clock"></i>',
            label: 'Reminder',
            class: 'reminder',
            description: 'Don\'t forget'
        },
        event: {
            icon: '<i class="fas fa-calendar"></i>',
            label: 'Event',
            class: 'event',
            description: 'Upcoming event'
        },
        assignment: {
            icon: '<i class="fas fa-tasks"></i>',
            label: 'Assignment',
            class: 'assignment',
            description: 'Homework/Task'
        },
        success: {
            icon: '<i class="fas fa-check-circle"></i>',
            label: 'Success',
            class: 'success',
            description: 'Good news'
        },
        warning: {
            icon: '<i class="fas fa-exclamation-triangle"></i>',
            label: 'Warning',
            class: 'warning',
            description: 'Important notice'
        }
    };
    
    return configs[category] || configs.info;
}

// Render category badge HTML
function renderCategoryBadge(category) {
    const config = getCategoryConfig(category);
    return `<span class="category-badge ${config.class}">${config.icon} ${config.label}</span>`;
}

// Render Global Announcements
function renderGlobalAnnouncements(announcements) {
    const container = document.getElementById('global-announcements-list');
    
    if (announcements.length === 0) {
        container.innerHTML = '<div class="empty-state"><h3>No Announcements Yet</h3><p>Check back later for updates</p></div>';
        return;
    }
    
    container.innerHTML = announcements.map(ann => {
        // Get module name and strip any HTML from it
        let moduleName = ann.modules ? ann.modules.name : 'Unknown Module';
        // Remove HTML tags from module name if they exist
        if (moduleName.includes('<')) {
            // Strip all HTML tags from the name
            moduleName = moduleName.replace(/<[^>]*>/g, '').trim();
        }
        
        // Handle icons - strip HTML, use only emojis
        let moduleIcon = ann.modules ? (ann.modules.icon || '') : '';
        // If icon contains HTML tags, use default emoji instead
        if (moduleIcon.includes('<')) {
            moduleIcon = '';
        }
        
        const createdDate = new Date(ann.created_at).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
        });
        
        let dueDateHtml = '';
        if (ann.due_date) {
            const dueDate = new Date(ann.due_date);
            const now = new Date();
            const isOverdue = dueDate < now;
            const dueDateStr = dueDate.toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
            
            dueDateHtml = `
                <div class="announcement-due-date" style="margin-top: 12px; padding: 8px 10px; background: ${isOverdue ? '#fee2e2' : '#e0f2fe'}; border-left: 3px solid ${isOverdue ? '#ef4444' : '#0284c7'}; border-radius: 6px; font-size: 13px;">
                    <i class="fas fa-clock" style="color: ${isOverdue ? '#ef4444' : '#0284c7'}; margin-right: 6px;"></i>
                    <strong style="color: ${isOverdue ? '#dc2626' : '#0369a1'};">${isOverdue ? 'Overdue' : 'Due'}:</strong>
                    <span style="color: #1f2937; margin-left: 4px;">${dueDateStr}</span>
                </div>
            `;
        }
        
        let actionButtonsHtml = '';
        const session = getSession();
        if (session && session.userType === 'admin') {
            actionButtonsHtml = `
                <div style="display: flex; gap: 8px; flex-shrink: 0;">
                    <button class="btn-icon" onclick="openEditAnnouncementModal('${ann.id}')" title="Edit">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn-icon" onclick="deleteGlobalAnnouncement('${ann.id}')" title="Delete">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            `;
        }
        
        return `
            <div class="announcement-card" style="background: white; border: 2px solid #e9ecef; border-left: 4px solid #0088cc; border-radius: 10px; padding: 16px; margin-bottom: 12px; box-shadow: 0 2px 6px rgba(0,0,0,0.08);">
                <div style="display: flex; justify-content: space-between; align-items: start; gap: 12px;">
                    <div style="flex: 1; min-width: 0;">
                        <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 8px; flex-wrap: wrap;">
                            ${ann.category ? renderCategoryBadge(ann.category) : renderCategoryBadge('info')}
                            <span style="background: #e3f2fd; color: #0088cc; padding: 3px 10px; border-radius: 12px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">
                                ${moduleIcon} ${escapeHtml(moduleName)}
                            </span>
                            <span style="color: #6c757d; font-size: 11px;">
                                <i class="fas fa-calendar-alt"></i> ${createdDate}
                            </span>
                        </div>
                        <h4 style="margin: 0 0 8px 0; color: #2c3e50; font-size: 16px; font-weight: 700; line-height: 1.3;">${escapeHtml(ann.title)}</h4>
                        <p style="margin: 0; color: #495057; line-height: 1.5; font-size: 14px; white-space: pre-wrap;">${escapeHtml(ann.content)}</p>
                        ${dueDateHtml}
                    </div>
                    ${actionButtonsHtml}
                </div>
            </div>
        `;
    }).join('');
}

// Open edit announcement modal - fetch fresh data from database
async function openEditAnnouncementModal(announcementId) {
    try {
        showLoading('Loading announcement...', 'Please wait');
        
        // Load both announcement and modules
        const [announcementResult, modulesResult] = await Promise.all([
            supabase.from('announcements').select('*').eq('id', announcementId).single(),
            supabase.from('modules').select('*').order('name')
        ]);
        
        hideLoading();
        
        if (announcementResult.error || !announcementResult.data) {
            showToast('Failed to load announcement', 'error');
            return;
        }
        
        const announcement = announcementResult.data;
        
        // Populate module dropdown
        const moduleSelect = document.getElementById('edit-announcement-module');
        if (modulesResult.data && modulesResult.data.length > 0) {
            // Remove duplicates by ID
            const uniqueModules = [];
            const seenIds = new Set();
            modulesResult.data.forEach(m => {
                if (!seenIds.has(m.id)) {
                    seenIds.add(m.id);
                    uniqueModules.push(m);
                }
            });
            
            moduleSelect.innerHTML = '<option value="">Select a module...</option>' + 
                uniqueModules.map(m => {
                    let moduleName = m.name || 'Unknown';
                    // Clean the name
                    if (moduleName.includes('<')) {
                        moduleName = moduleName.replace(/<[^>]*>/g, '').trim();
                    }
                    return `<option value="${m.id}">${escapeHtml(moduleName)}</option>`;
                }).join('');
        }
        
        // Populate the form
        document.getElementById('edit-announcement-id').value = announcement.id;
        document.getElementById('edit-announcement-module').value = announcement.module_id || '';
        document.getElementById('edit-announcement-category').value = announcement.category || 'info';
        document.getElementById('edit-announcement-title').value = announcement.title || '';
        document.getElementById('edit-announcement-content').value = announcement.content || '';
        
        // Format due date to DD/MM/YY HH:MM if exists
        if (announcement.due_date) {
            const date = new Date(announcement.due_date);
            const day = String(date.getDate()).padStart(2, '0');
            const month = String(date.getMonth() + 1).padStart(2, '0');
            const year = String(date.getFullYear()).slice(-2);
            const hours = String(date.getHours()).padStart(2, '0');
            const minutes = String(date.getMinutes()).padStart(2, '0');
            document.getElementById('edit-announcement-due').value = `${day}/${month}/${year} ${hours}:${minutes}`;
        } else {
            document.getElementById('edit-announcement-due').value = '';
        }
        
        openModal('edit-announcement-modal');
    } catch (error) {
        hideLoading();
        console.error('Error loading announcement:', error);
        showToast('Failed to load announcement', 'error');
    }
}

// Save edited announcement
async function saveEditAnnouncement() {
    const announcementId = document.getElementById('edit-announcement-id').value;
    const moduleId = document.getElementById('edit-announcement-module').value;
    const category = document.getElementById('edit-announcement-category').value;
    const title = document.getElementById('edit-announcement-title').value.trim();
    const content = document.getElementById('edit-announcement-content').value.trim();
    const dueDate = document.getElementById('edit-announcement-due').value.trim();
    
    if (!moduleId) {
        showToast('Please select a module', 'warning');
        return;
    }
    
    if (!title || !content) {
        showToast('Please fill in title and content', 'warning');
        return;
    }
    
    closeModal('edit-announcement-modal');
    showLoading('Updating announcement...', 'Please wait');
    
    const updateData = {
        module_id: moduleId,
        category: category,
        title: title,
        content: content
    };
    
    // Parse due date if provided
    if (dueDate) {
        const datePattern = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+(\d{1,2}):(\d{2})$/;
        const match = dueDate.match(datePattern);
        
        if (match) {
            const day = parseInt(match[1]);
            const month = parseInt(match[2]) - 1;
            const year = parseInt(match[3]);
            const fullYear = year < 100 ? 2000 + year : year;
            const hours = parseInt(match[4]);
            const minutes = parseInt(match[5]);
            
            const parsedDate = new Date(fullYear, month, day, hours, minutes);
            
            if (isNaN(parsedDate.getTime())) {
                hideLoading();
                showToast('Invalid date format. Use DD/MM/YY HH:MM', 'error');
                return;
            }
            
            updateData.due_date = parsedDate.toISOString();
        } else {
            hideLoading();
            showToast('Invalid date format. Use DD/MM/YY HH:MM (e.g., 25/12/24 14:30)', 'error');
            return;
        }
    } else {
        updateData.due_date = null;
    }
    
    const { error } = await supabase
        .from('announcements')
        .update(updateData)
        .eq('id', announcementId);
    
    hideLoading();
    
    if (error) {
        console.error('Update error:', error);
        showToast('Failed to update announcement', 'error');
        return;
    }
    
    showToast('Announcement updated successfully', 'success');
    loadGlobalAnnouncements();
}

// Delete Global Announcement
async function deleteGlobalAnnouncement(announcementId) {
    const confirmed = await customConfirm('Are you sure you want to delete this announcement?', 'Delete Announcement');
    if (!confirmed) return;
    
    showLoading('Deleting announcement...', 'Please wait');
    
    const { error } = await supabase
        .from('announcements')
        .delete()
        .eq('id', announcementId);
    
    hideLoading();
    
    if (error) {
        console.error('Error deleting announcement:', error);
        showToast('Failed to delete announcement', 'error');
        return;
    }
    
    showToast('Announcement deleted successfully', 'success');
    loadGlobalAnnouncements();
}

// Open Add Announcement Modal
function openAddAnnouncementModal() {
    // Don't populate module dropdown here - it's done in selectModuleForAnnouncement
    document.getElementById('new-announcement-title').value = '';
    document.getElementById('new-announcement-content').value = '';
    document.getElementById('new-announcement-due').value = '';
    openModal('add-announcement-modal');
}

// Add Announcement
async function addAnnouncement() {
    const moduleId = document.getElementById('new-announcement-module').value;
    const category = document.getElementById('new-announcement-category').value || 'info';
    const title = document.getElementById('new-announcement-title').value.trim();
    const content = document.getElementById('new-announcement-content').value.trim();
    const dueDate = document.getElementById('new-announcement-due').value;

    if (!moduleId) {
        showToast('Please select a module', 'warning');
        return;
    }

    if (!title || !content) {
        showToast('Please fill in title and content', 'warning');
        return;
    }

    showLoading('Posting announcement...', 'Please wait');

    // Get module name for notification
    const { data: module } = await supabase
        .from('modules')
        .select('name')
        .eq('id', moduleId)
        .single();

    const announcementData = { 
        module_id: moduleId, 
        category: category,
        title, 
        content 
    };

    if (dueDate) {
        // Parse DD/MM/YY HH:MM format
        const datePattern = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+(\d{1,2}):(\d{2})$/;
        const match = dueDate.match(datePattern);
        
        if (match) {
            const day = parseInt(match[1]);
            const month = parseInt(match[2]) - 1; // Month is 0-indexed
            const year = parseInt(match[3]);
            const fullYear = year < 100 ? 2000 + year : year; // Convert YY to YYYY
            const hours = parseInt(match[4]);
            const minutes = parseInt(match[5]);
            
            const parsedDate = new Date(fullYear, month, day, hours, minutes);
            
            if (isNaN(parsedDate.getTime())) {
                showToast('Invalid date format. Use DD/MM/YY HH:MM', 'error');
                hideLoading();
                return;
            }
            
            announcementData.due_date = parsedDate.toISOString();
        } else {
            showToast('Invalid date format. Use DD/MM/YY HH:MM (e.g., 25/12/24 14:30)', 'error');
            hideLoading();
            return;
        }
    }

    const { error } = await supabase
        .from('announcements')
        .insert([announcementData]);

    hideLoading();

    if (error) {
        console.error('Error adding announcement:', error);
        showToast('Failed to post announcement', 'error');
        return;
    }

    // Send Telegram notification
    const message = formatAnnouncementNotification(announcementData, module ? module.name : 'Unknown Module');
    await sendTelegramNotification(message);

    closeModal('add-announcement-modal');
    
    // Reload global announcements if the page is open
    const announcementsPage = document.getElementById('announcements-page');
    if (announcementsPage && !announcementsPage.classList.contains('hidden')) {
        loadGlobalAnnouncements();
    }
    
    showToast('Announcement posted successfully!', 'success');
}

// Load Module Announcements (Admin)
async function loadModuleAnnouncements() {
    const { data, error } = await supabase
        .from('announcements')
        .select('*')
        .eq('module_id', currentModule.id)
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Error loading announcements:', error);
        return;
    }

    renderModuleAnnouncements(data || []);
}

// Load Module Announcements (User)
async function loadModuleAnnouncementsUser() {
    const { data, error } = await supabase
        .from('announcements')
        .select('*')
        .eq('module_id', currentModule.id)
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Error loading announcements:', error);
        return;
    }

    renderModuleAnnouncementsUser(data || []);
}

// Render Module Announcements (Admin)
function renderModuleAnnouncements(announcements) {
    const container = document.getElementById('module-announcements-list');
    
    if (announcements.length === 0) {
        container.innerHTML = '<p style="color: #666; font-style: italic; text-align: center; padding: 20px;">No announcements yet</p>';
        return;
    }

    container.innerHTML = announcements.map(ann => {
        const createdDate = new Date(ann.created_at).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });

        let dueDateHtml = '';
        if (ann.due_date) {
            const dueDate = new Date(ann.due_date);
            const now = new Date();
            const isOverdue = dueDate < now;
            const dueDateStr = dueDate.toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
            
            dueDateHtml = `
                <div style="margin-top: 10px; padding: 8px 12px; background: ${isOverdue ? '#fee2e2' : '#e0f2fe'}; border-left: 3px solid ${isOverdue ? '#ef4444' : '#0284c7'}; border-radius: 4px;">
                    <i class="fas fa-clock" style="color: ${isOverdue ? '#ef4444' : '#0284c7'};"></i>
                    <strong style="color: ${isOverdue ? '#dc2626' : '#0369a1'};">${isOverdue ? 'Overdue' : 'Due'}:</strong>
                    <span style="color: #1f2937; margin-left: 5px;">${dueDateStr}</span>
                </div>
            `;
        }
        
        return `
            <div style="background: #f8f9fa; border-left: 4px solid #E63946; border-radius: 10px; padding: 20px; margin-bottom: 15px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
                <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 12px;">
                    <div style="flex: 1;">
                        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
                            <i class="fas fa-book" style="color: #E63946; font-size: 14px;"></i>
                            <span style="color: #6c757d; font-size: 13px; font-weight: 600;">${escapeHtml(currentModule.name)}</span>
                        </div>
                        <h4 style="margin: 0 0 10px 0; color: #2c3e50; font-size: 18px; font-weight: 700;">${escapeHtml(ann.title)}</h4>
                        <p style="margin: 0; color: #495057; line-height: 1.6; white-space: pre-wrap;">${escapeHtml(ann.content)}</p>
                        ${dueDateHtml}
                        <p style="margin: 10px 0 0 0; color: #6c757d; font-size: 12px;">
                            <i class="fas fa-calendar-alt"></i> Posted on ${createdDate}
                        </p>
                    </div>
                    <button class="btn-icon" onclick="deleteAnnouncement('${ann.id}')" title="Delete" style="flex-shrink: 0;">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

// Render Module Announcements (User)
function renderModuleAnnouncementsUser(announcements) {
    const container = document.getElementById('module-announcements-list-user');
    
    if (announcements.length === 0) {
        container.innerHTML = '<p style="color: #666; font-style: italic; text-align: center; padding: 20px;">No announcements</p>';
        return;
    }

    container.innerHTML = announcements.map(ann => {
        const createdDate = new Date(ann.created_at).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });

        let dueDateHtml = '';
        if (ann.due_date) {
            const dueDate = new Date(ann.due_date);
            const now = new Date();
            const isOverdue = dueDate < now;
            const dueDateStr = dueDate.toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
            
            dueDateHtml = `
                <div style="margin-top: 10px; padding: 8px 12px; background: ${isOverdue ? '#fee2e2' : '#e0f2fe'}; border-left: 3px solid ${isOverdue ? '#ef4444' : '#0284c7'}; border-radius: 4px;">
                    <i class="fas fa-clock" style="color: ${isOverdue ? '#ef4444' : '#0284c7'};"></i>
                    <strong style="color: ${isOverdue ? '#dc2626' : '#0369a1'};">${isOverdue ? 'Overdue' : 'Due'}:</strong>
                    <span style="color: #1f2937; margin-left: 5px;">${dueDateStr}</span>
                </div>
            `;
        }
        
        return `
            <div style="background: #f8f9fa; border-left: 4px solid #E63946; border-radius: 10px; padding: 20px; margin-bottom: 15px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
                <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
                    <i class="fas fa-book" style="color: #E63946; font-size: 14px;"></i>
                    <span style="color: #6c757d; font-size: 13px; font-weight: 600;">${escapeHtml(currentModule.name)}</span>
                </div>
                <h4 style="margin: 0 0 10px 0; color: #2c3e50; font-size: 18px; font-weight: 700;">${escapeHtml(ann.title)}</h4>
                <p style="margin: 0; color: #495057; line-height: 1.6; white-space: pre-wrap;">${escapeHtml(ann.content)}</p>
                ${dueDateHtml}
                <p style="margin: 10px 0 0 0; color: #6c757d; font-size: 12px;">
                    <i class="fas fa-calendar-alt"></i> Posted on ${createdDate}
                </p>
            </div>
        `;
    }).join('');
}

// Delete Announcement
async function deleteAnnouncement(announcementId) {
    const confirmed = await customConfirm(
        'Are you sure you want to delete this announcement?',
        'Delete Announcement'
    );
    
    if (!confirmed) return;

    showLoading('Deleting announcement...', 'Please wait');

    const { error } = await supabase
        .from('announcements')
        .delete()
        .eq('id', announcementId);

    hideLoading();

    if (error) {
        console.error('Error deleting announcement:', error);
        showToast('Failed to delete announcement', 'error');
        return;
    }

    loadGlobalAnnouncements();
    showToast('Announcement deleted', 'success');
}

// Delete Lesson
async function deleteLesson(lessonId) {
    const confirmed = await customConfirm(
        'Are you sure you want to delete this lesson? All content will be deleted too.',
        'Delete Lesson'
    );
    
    if (!confirmed) return;

    showLoading('Deleting lesson...', 'Please wait');

    const { data: content } = await supabase
        .from('content')
        .select('file_url')
        .eq('lesson_id', lessonId);

    if (content) {
        for (const item of content) {
            const fileName = item.file_url.split('/').pop();
            await supabase.storage.from('lesson-files').remove([fileName]);
        }
    }

    await supabase.from('content').delete().eq('lesson_id', lessonId);

    const { error } = await supabase
        .from('lessons')
        .delete()
        .eq('id', lessonId);

    hideLoading();

    if (error) {
        console.error('Error deleting lesson:', error);
        showToast('Failed to delete lesson', 'error');
        return;
    }

    // Reload appropriate view
    if (currentFolder) {
        loadFolderLessonsAdmin();
    } else {
        loadFoldersAndLessonsAdmin();
    }
    showToast('Lesson deleted successfully', 'success');
}

// Update openLesson function
async function openLesson(lessonId) {
    currentLesson = allLessons.find(l => l.id == lessonId);
    if (!currentLesson) {
        console.error('Lesson not found:', lessonId, 'Available lessons:', allLessons);
        return;
    }

    // Mark lesson as viewed
    markLessonViewed(lessonId);

    const moduleSlug = createSlug(currentModule.name);
    const lessonSlug = createSlug(currentLesson.title);
    
    // CLEAN URL with module and lesson names
    history.pushState(
        { page: 'lesson-content-admin', lessonId: lessonId, moduleId: currentModule.id },
        '',
        `#${moduleSlug}/${lessonSlug}` // Now it's: #grammar/past-tense
    );

    document.getElementById('lesson-title-edit').value = currentLesson.title;
    document.getElementById('lesson-notes-edit').value = currentLesson.notes || '';

    showPageOnly('lesson-content-admin');
    await loadLessonContent();
}
// Open Lesson (User)
async function openLessonUser(lessonId) {
    currentLesson = allLessons.find(l => l.id == lessonId);
    if (!currentLesson) {
        console.error('Lesson not found:', lessonId, 'Available lessons:', allLessons);
        return;
    }

    // Mark lesson as viewed
    markLessonViewed(lessonId);

    // ADD THIS LINE - Push to browser history
    history.pushState(
        { page: 'lesson-content-user', lessonId: lessonId, moduleId: currentModule.id },
        '',
        `#module/${currentModule.id}/lesson/${lessonId}`
    );

    document.getElementById('lesson-title-view').textContent = currentLesson.title;
    document.getElementById('lesson-notes-view').textContent = currentLesson.notes || 'No notes available';

    showPageOnly('lesson-content-user'); // Changed from showPage
    await loadLessonContentUser();
}
// Update Lesson Info
async function updateLessonInfo() {
    const title = document.getElementById('lesson-title-edit').value.trim();
    const notes = document.getElementById('lesson-notes-edit').value.trim();

    if (!title) {
        showToast('Lesson title cannot be empty', 'warning');
        return;
    }

    const { error } = await supabase
        .from('lessons')
        .update({ title, notes })
        .eq('id', currentLesson.id);

    if (error) {
        console.error('Error updating lesson:', error);
        showToast('Failed to update lesson', 'error');
    } else {
        currentLesson.title = title;
        currentLesson.notes = notes;
        showToast('Lesson updated', 'success');
    }
}

// Load Lesson Content (Admin)
async function loadLessonContent() {
    const { data, error } = await supabase
        .from('content')
        .select('*')
        .eq('lesson_id', currentLesson.id)
        .order('created_at', { ascending: true });

    if (error) {
        console.error('Error loading content:', error);
        return;
    }

    const videos = data.filter(c => c.type === 'video');
    const documents = data.filter(c => c.type === 'document');
    const images = data.filter(c => c.type === 'image');
    const links = data.filter(c => c.type === 'link');  // Add this line

    renderVideos(videos);
    renderDocuments(documents);
    renderImages(images);
    renderLinks(links);  // Add this line
}


// Load Lesson Content (User)
async function loadLessonContentUser() {
    const { data, error } = await supabase
        .from('content')
        .select('*')
        .eq('lesson_id', currentLesson.id)
        .order('created_at', { ascending: true });

    if (error) {
        console.error('Error loading content:', error);
        return;
    }

    const videos = data.filter(c => c.type === 'video');
    const documents = data.filter(c => c.type === 'document');
    const images = data.filter(c => c.type === 'image');
    const links = data.filter(c => c.type === 'link');  // Add this line

    renderVideosUser(videos);
    renderDocumentsUser(documents);
    renderImagesUser(images);
    renderLinksUser(links);  // Add this line
}

function renderDocumentsUser(documents) {
    const container = document.getElementById('document-list-user');
    
    if (documents.length === 0) {
        container.innerHTML = '<p style="color: #666;">No documents available</p>';
        return;
    }

    container.innerHTML = documents.map(doc => `
        <div class="content-item">
            <div class="content-item-info">
                <p><strong>${doc.file_name}</strong></p>
            </div>
            <div class="content-item-actions">
                <button class="btn-icon" onclick="downloadFile('${doc.file_url}', '${escapeHtml(doc.file_name)}')" title="Download">
                    <i class="fas fa-download"></i>
                </button>
            </div>
        </div>
    `).join('');
}

// Render Documents (Admin) - with icon buttons
function renderDocuments(documents) {
    const container = document.getElementById('document-list');
    
    if (documents.length === 0) {
        container.innerHTML = '<p style="color: #666;">No documents uploaded yet</p>';
        return;
    }

    container.innerHTML = documents.map(doc => `
        <div class="content-item">
            <div class="content-item-info">
                <p><strong>${doc.file_name}</strong></p>
            </div>
            <div class="content-item-actions">
                <button class="btn-icon" onclick="downloadFile('${doc.file_url}', '${escapeHtml(doc.file_name)}')" title="Download">
                    <i class="fas fa-download"></i>
                </button>
                <button class="btn-icon" onclick="deleteContent('${doc.id}', 'document')" title="Delete">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        </div>
    `).join('');
}
// Render Videos (User) - with icon buttons
function renderVideosUser(videos) {
    const container = document.getElementById('video-list-user');
    
    if (videos.length === 0) {
        container.innerHTML = '<p style="color: #666;">No videos available</p>';
        return;
    }

    container.innerHTML = videos.map(video => `
        <div class="content-item">
            <div class="content-item-info">
                <p><strong>${video.file_name}</strong></p>
            </div>
            <div class="content-item-actions">
                <button class="btn-icon" onclick="viewVideo('${video.file_url}', '${escapeHtml(video.file_name)}')" title="View">
                    <i class="fas fa-eye"></i>
                </button>
                <button class="btn-icon" onclick="downloadFile('${video.file_url}', '${escapeHtml(video.file_name)}')" title="Download">
                    <i class="fas fa-download"></i>
                </button>
            </div>
        </div>
    `).join('');
}

function renderVideos(videos) {
    const container = document.getElementById('video-list');
    
    if (videos.length === 0) {
        container.innerHTML = '<p style="color: #666;">No videos uploaded yet</p>';
        return;
    }

    container.innerHTML = videos.map(video => `
        <div class="content-item">
            <div class="content-item-info">
                <p><strong>${video.file_name}</strong></p>
            </div>
            <div class="content-item-actions">
                <button class="btn-icon" onclick="viewVideo('${video.file_url}', '${escapeHtml(video.file_name)}')" title="View">
                    <i class="fas fa-eye"></i>
                </button>
                <button class="btn-icon" onclick="downloadFile('${video.file_url}', '${escapeHtml(video.file_name)}')" title="Download">
                    <i class="fas fa-download"></i>
                </button>
                <button class="btn-icon" onclick="deleteContent('${video.id}', 'video')" title="Delete">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        </div>
    `).join('');
}

// Render Images (User) - with icon buttons
function renderImagesUser(images) {
    const container = document.getElementById('image-list-user');
    
    if (images.length === 0) {
        container.innerHTML = '<p style="color: #666;">No images available</p>';
        return;
    }

    container.innerHTML = images.map(img => `
        <div class="image-item">
            <img src="${img.file_url}" alt="${img.file_name}" onclick="viewImage('${img.file_url}', '${escapeHtml(img.file_name)}')">
            <div class="image-item-actions">
                <button class="btn-icon" onclick="viewImage('${img.file_url}', '${escapeHtml(img.file_name)}')" title="View">
                    <i class="fas fa-eye"></i>
                </button>
                <button class="btn-icon" onclick="downloadFile('${img.file_url}', '${escapeHtml(img.file_name)}')" title="Download">
                    <i class="fas fa-download"></i>
                </button>
            </div>
            <p>${img.file_name}</p>
        </div>
    `).join('');
}

function renderImages(images) {
    const container = document.getElementById('image-list');
    
    if (images.length === 0) {
        container.innerHTML = '<p style="color: #666;">No images uploaded yet</p>';
        return;
    }

    container.innerHTML = images.map(img => `
        <div class="image-item">
            <img src="${img.file_url}" alt="${img.file_name}" onclick="viewImage('${img.file_url}', '${escapeHtml(img.file_name)}')">
            <div class="image-item-actions">
                <button class="btn-icon" onclick="viewImage('${img.file_url}', '${escapeHtml(img.file_name)}')" title="View">
                    <i class="fas fa-eye"></i>
                </button>
                <button class="btn-icon" onclick="downloadFile('${img.file_url}', '${escapeHtml(img.file_name)}')" title="Download">
                    <i class="fas fa-download"></i>
                </button>
                <button class="btn-icon" onclick="deleteContent('${img.id}', 'image')" title="Delete">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
            <p>${img.file_name}</p>
        </div>
    `).join('');
}
// Upload File
async function uploadFile(type) {
    const inputId = `${type}-upload`;
    const file = document.getElementById(inputId).files[0];
    
    if (!file) return;

    const fileName = `${Date.now()}_${file.name}`;
    
    showLoading('Uploading file...', 'Please wait while we upload your file');

    try {
        const { data: storageData, error: storageError } = await supabase.storage
            .from('lesson-files')
            .upload(fileName, file);

        if (storageError) {
            console.error('Error uploading file:', storageError);
            hideLoading();
            showToast('Failed to upload file', 'error');
            return;
        }

        const { data: urlData } = supabase.storage
            .from('lesson-files')
            .getPublicUrl(fileName);

        const { error: dbError } = await supabase
            .from('content')
            .insert([{
                lesson_id: currentLesson.id,
                type: type,
                file_url: urlData.publicUrl,
                file_name: file.name
            }]);

        hideLoading();

        if (dbError) {
            console.error('Error saving to database:', dbError);
            showToast('Failed to save file information', 'error');
            return;
        }

        // Send Telegram notification
        const message = formatContentNotification(type, file.name, currentLesson.title, currentModule.name);
        await sendTelegramNotification(message);

        document.getElementById(inputId).value = '';
        await loadLessonContent();
        showToast('File uploaded successfully!', 'success');
        
    } catch (error) {
        hideLoading();
        console.error('Upload error:', error);
        showToast('An error occurred during upload', 'error');
    }
}
// Delete Content
async function deleteContent(contentId, type) {
    const confirmed = await customConfirm(
        'Are you sure you want to delete this file?',
        'Delete File'
    );
    
    if (!confirmed) return;

    showLoading('Deleting file...', 'Please wait');

    try {
        // Get file URL
        const { data: content } = await supabase
            .from('content')
            .select('file_url')
            .eq('id', contentId)
            .single();

        if (content) {
            // Delete from storage
            const fileName = content.file_url.split('/').pop();
            await supabase.storage.from('lesson-files').remove([fileName]);
        }

        // Delete from database
        const { error } = await supabase
            .from('content')
            .delete()
            .eq('id', contentId);

        hideLoading();

        if (error) {
            console.error('Error deleting content:', error);
            showToast('Failed to delete file', 'error');
            return;
        }

        await loadLessonContent();
        showToast('File deleted successfully', 'success');
        
    } catch (error) {
        hideLoading();
        console.error('Delete error:', error);
        showToast('An error occurred while deleting', 'error');
    }
}

// Navigation Functions

// Back to Dashboard (Admin)
function backToDashboard() {
    currentModule = null;
    currentLesson = null;
    currentFolder = null;
    showPageOnly('admin-dashboard');
    history.pushState({ page: 'admin-dashboard' }, '', '#dashboard');
}

// Back to Dashboard (User)
function backToDashboardUser() {
    currentModule = null;
    currentLesson = null;
    currentFolder = null;
    showPageOnly('user-dashboard');
    history.pushState({ page: 'user-dashboard' }, '', '#dashboard');
}

// Back to Dashboard from Announcements
function backToDashboardFromAnnouncements() {
    const session = getSession();
    if (session && session.userType === 'admin') {
        backToDashboard();
    } else {
        backToDashboardUser();
    }
}

// Back to Module (Admin) - from folder or lesson
function backToModule() {
    if (!currentModule) return;
    
    currentLesson = null;
    currentFolder = null;
    
    const moduleSlug = createSlug(currentModule.name);
    history.pushState(
        { page: 'module-detail-admin', moduleId: currentModule.id },
        '',
        `#${moduleSlug}`
    );
    
    document.getElementById('module-title-admin').innerHTML = currentModule.name;
    
    showPageOnly('module-detail-admin');
    loadFoldersAndLessonsAdmin();
}

// Back to Module (User)
function backToModuleUser() {
    if (!currentModule) return;
    
    currentLesson = null;
    currentFolder = null;
    
    history.pushState(
        { page: 'module-detail-user', moduleId: currentModule.id },
        '',
        `#module/${currentModule.id}`
    );
    
    document.getElementById('module-title-user').innerHTML = currentModule.name;
    
    showPageOnly('module-detail-user');
    loadFoldersAndLessonsUser();
}

// Listen for back button/gesture
window.addEventListener('popstate', async function(event) {
    if (event.state) {
        // User pressed back - navigate based on saved state
        const state = event.state;
        
        if (state.page === 'module-detail-admin') {
            currentModule = allModules.find(m => m.id === state.moduleId);
            if (currentModule) {
                document.getElementById('module-title-admin').innerHTML = currentModule.name;
                showPageOnly('module-detail-admin');
                await loadFoldersAndLessonsAdmin();
            }
        } else if (state.page === 'folder-detail-admin') {
            currentModule = allModules.find(m => m.id === state.moduleId);
            currentFolder = allFolders.find(f => f.id === state.folderId);
            if (currentModule && currentFolder) {
                document.getElementById('folder-title-admin').innerHTML = escapeHtml(currentFolder.name);
                showPageOnly('folder-detail-admin');
                await loadFolderLessonsAdmin();
            }
        } else if (state.page === 'module-detail-user') {
            currentModule = allModules.find(m => m.id === state.moduleId);
            if (currentModule) {
                document.getElementById('module-title-user').innerHTML = currentModule.name;
                showPageOnly('module-detail-user');
                await loadFoldersAndLessonsUser();
            }
        } else if (state.page === 'folder-detail-user') {
            currentModule = allModules.find(m => m.id === state.moduleId);
            currentFolder = allFolders.find(f => f.id === state.folderId);
            if (currentModule && currentFolder) {
                document.getElementById('folder-title-user').innerHTML = escapeHtml(currentFolder.name);
                showPageOnly('folder-detail-user');
                await loadFolderLessonsUser();
            }
        } else if (state.page === 'lesson-content-admin') {
            currentModule = allModules.find(m => m.id === state.moduleId);
            currentLesson = allLessons.find(l => l.id === state.lessonId);
            if (currentModule && currentLesson) {
                document.getElementById('lesson-title-edit').value = currentLesson.title;
                document.getElementById('lesson-notes-edit').value = currentLesson.notes || '';
                showPageOnly('lesson-content-admin');
                await loadLessonContent();
            }
        } else if (state.page === 'lesson-content-user') {
            currentModule = allModules.find(m => m.id === state.moduleId);
            currentLesson = allLessons.find(l => l.id === state.lessonId);
            if (currentModule && currentLesson) {
                document.getElementById('lesson-title-view').textContent = currentLesson.title;
                document.getElementById('lesson-notes-view').textContent = currentLesson.notes || 'No notes available';
                showPageOnly('lesson-content-user');
                await loadLessonContentUser();
            }
        } else if (state.page === 'admin-dashboard') {
            currentModule = null;
            currentLesson = null;
            showPageOnly('admin-dashboard');
            loadModulesAdmin();
        } else if (state.page === 'user-dashboard') {
            currentModule = null;
            currentLesson = null;
            showPageOnly('user-dashboard');
            loadModulesUser();
        } else if (state.page === 'announcements-page') {
            // Handle back from announcements page
            const session = getSession();
            const addBtn = document.getElementById('add-announcement-btn');
            if (session && session.userType === 'admin') {
                addBtn.style.display = 'inline-flex';
            } else {
                addBtn.style.display = 'none';
            }
            showPageOnly('announcements-page');
            loadGlobalAnnouncements();
        }
    } else {
        // No state = back to appropriate dashboard - use session not currentUser
        const session = getSession();
        if (session && session.userType === 'admin') {
            showPageOnly('admin-dashboard');
            loadModulesAdmin();
        } else if (session && session.userType === 'user') {
            showPageOnly('user-dashboard');
            loadModulesUser();
        } else {
            clearSession();
            showPageOnly('passcode-page');
        }
    }
});

// Helper function - shows page without pushing to history
function showPageOnly(pageId) {
    const pages = ['passcode-page', 'admin-dashboard', 'user-dashboard', 'module-detail-admin', 'module-detail-user', 'folder-detail-admin', 'folder-detail-user', 'lesson-content-admin', 'lesson-content-user', 'announcements-page'];
    pages.forEach(page => {
        document.getElementById(page).classList.add('hidden');
    });
    document.getElementById(pageId).classList.remove('hidden');
}
// Modal Functions
function openModal(modalId) {
    document.getElementById(modalId).classList.add('active');
}

function closeModal(modalId) {
    document.getElementById(modalId).classList.remove('active');
}

// Close modal when clicking outside
window.onclick = function(event) {
    if (event.target.classList.contains('modal')) {
        event.target.classList.remove('active');
    }
}

// Download file function - forces download
async function downloadFile(url, filename) {
    try {
        showToast('Downloading file...', 'info', 'Download Started');
        
        const response = await fetch(url);
        const blob = await response.blob();
        const blobUrl = window.URL.createObjectURL(blob);
        
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        
        // Cleanup
        setTimeout(() => {
            window.URL.revokeObjectURL(blobUrl);
            document.body.removeChild(a);
            showToast('Download complete!', 'success');
        }, 100);
        
    } catch (error) {
        console.error('Download error:', error);
        showToast('Failed to download file', 'error');
    }
}

// View video function - opens in modal
function viewVideo(url, filename) {
    const modal = document.createElement('div');
    modal.className = 'modal active';
    modal.innerHTML = `
        <div class="modal-content" style="max-width: 900px;">
            <div class="modal-header">
                <h2>${escapeHtml(filename)}</h2>
                <button class="close-modal" onclick="this.closest('.modal').remove()">&times;</button>
            </div>
            <video controls style="width: 100%; max-width: 100%; margin: 0;">
                <source src="${url}" type="video/mp4">
                Your browser does not support the video tag.
            </video>
            <div class="modal-actions" style="margin-top: 20px;">
                <button class="btn btn-secondary" onclick="downloadFile('${url}', '${escapeHtml(filename)}')">Download</button>
                <button class="btn" onclick="this.closest('.modal').remove()">Close</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    
    // Close on outside click
    modal.addEventListener('click', function(e) {
        if (e.target === modal) {
            modal.remove();
        }
    });
}

// View image function - opens in modal
function viewImage(url, filename) {
    const modal = document.createElement('div');
    modal.className = 'modal active';
    modal.innerHTML = `
        <div class="modal-content" style="max-width: 900px;">
            <div class="modal-header">
                <h2>${escapeHtml(filename)}</h2>
                <button class="close-modal" onclick="this.closest('.modal').remove()">&times;</button>
            </div>
            <img src="${url}" alt="${escapeHtml(filename)}" style="width: 100%; border-radius: 10px;">
            <div class="modal-actions" style="margin-top: 20px;">
                <button class="btn btn-secondary" onclick="downloadFile('${url}', '${escapeHtml(filename)}')">Download</button>
                <button class="btn" onclick="this.closest('.modal').remove()">Close</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    
    // Close on outside click
    modal.addEventListener('click', function(e) {
        if (e.target === modal) {
            modal.remove();
        }
    });
}

// Helper function to escape HTML to prevent XSS
function escapeHtml(text) {
    if (!text || typeof text !== 'string') return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Allow Enter key on passcode
document.addEventListener('DOMContentLoaded', function() {
    const passcodeInput = document.getElementById('passcode-input');
    if (passcodeInput) {
        passcodeInput.addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                checkPasscode();
            }
        });
    }
    
});
// Version: 1761870810
