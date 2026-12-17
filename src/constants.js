/**
 * Directory and Path Constants
 */
const STORYTELLER_DIR = '.storyteller';

/**
 * Server Configuration
 */
const PLAYBACK_SERVER_PORT = 53140;
//the playback server uses the next port if this one is taken so the URLs are built with the real port
const getPlaybackUrl = (port) => `http://localhost:${port}`;
const getPlaybackIndexUrl = (port) => `${getPlaybackUrl(port)}/index.html`;
const getPlaybackCommentUrl = (port) => `${getPlaybackUrl(port)}/playback.html?comment=true`;

/**
 * Timing Constants (in milliseconds)
 */
const MOVE_DETECTION_WINDOW_MS = 50;
//folders directly inside the workspace whose names start with this get a
//Storyteller project automatically (any other folder is opt-in)
const PROJECT_FOLDER_PATTERN = /^project/i;
const STATUS_BAR_MESSAGE_TIMEOUT_MS = 5000;
const STARTUP_DELAY_MS = 1;
const IGNORE_FILE_DEBOUNCE_MS = 3000;

/**
 * File Names
 */
const PROJECT_ZIP_NAME = 'stProject.zip';
const PLAYBACK_ZIP_NAME = 'playbackOnly.zip';

/**
 * Documentation URLs
 */
const IGNORE_FILE_DOCS_URL = 'https://github.com/markm208/storyteller/wiki/Ignoring-files';

/**
 * Extension Configuration Keys
 */
const CONFIG_NAMESPACE = 'storyteller';
const CONFIG_OPENAI_API_KEY = 'openaiApiKey';

/**
 * Command Identifiers
 */
const COMMANDS = {
    START: 'storyteller.startStoryteller',
    STOP: 'storyteller.stopStoryteller',
    PLAYBACK_NO_COMMENT: 'storyteller.startPlaybackNoComment',
    PLAYBACK_TO_COMMENT: 'storyteller.startPlaybackToMakeAComment',
    STATE: 'storyteller.storytellerState',
    CURRENT_DEVELOPERS: 'storyteller.currentActiveDevelopers',
    CREATE_DEVELOPER: 'storyteller.createNewDeveloper',
    ADD_DEVELOPERS: 'storyteller.addDevelopersToActiveGroup',
    REMOVE_DEVELOPERS: 'storyteller.removeDevelopersFromActiveGroup',
    ZIP_PROJECT: 'storyteller.zipProject',
    ZIP_PLAYBACK: 'storyteller.zipViewablePlayback',
    PREVIEW_PERFECT: 'storyteller.previewPerfectProgrammer',
    REPLACE_PERFECT: 'storyteller.replaceWithPerfectProgrammer',
    PLAYBACK_SELECTED: 'storyteller.playbackSelectedText',
    CREATE_IGNORE_FILE: 'storyteller.createIgnoreFile',
    DELETE_FILE_HISTORY: 'storyteller.deleteFileHistory',
    CREATE_BOOK: 'storyteller.createNewBook',
    ADD_PLAYBACK_TO_BOOK: 'storyteller.addPlaybackToBook',
    REGENERATE_BOOK_INDEX: 'storyteller.regenerateBookIndex',
    DELETE_PLAYBACK_FROM_BOOK: 'storyteller.deletePlaybackFromBook',
    SET_AI_API_URL: 'storyteller.setAiApiUrl',
    EXPORT_STANDALONE_PLAYBACK: 'storyteller.exportStandalonePlayback',
    IMPORT_PLAYBACK_FROM_URL: 'storyteller.importPlaybackFromUrl',
    ADD_MARKER: 'storyteller.addMarker'
};

/**
 * Status Bar Configuration
 */
const STATUS_BAR = {
    ALIGNMENT: 'left',
    PRIORITY: 10,
    
    STARTING: {
        text: 'Starting Storyteller $(sync~spin)',
        tooltip: 'Starting Storyteller - please do not edit any files or dirs until this is complete',
        command: COMMANDS.STATE
    },
    READY_TO_START: {
        text: '$(circle-outline) Start Storyteller',
        tooltip: 'Start using Storyteller in this workspace',
        command: COMMANDS.START
    },
    ACTIVE: {
        text: '$(record) Start Playback',
        tooltip: 'Start a Storyteller playback in the browser',
        command: COMMANDS.PLAYBACK_NO_COMMENT,
        showMarkerButton: true
    },
    RECORDING: {
        text: '$(pulse) Storyteller Recording',
        tooltip: 'Storyteller is recording changes',
        command: COMMANDS.PLAYBACK_NO_COMMENT,
        showMarkerButton: true
    },
    UNTRACKED: {
        text: '$(warning) Not in a Storyteller project',
        tooltip: 'Changes to this file are not being recorded because it is not inside a Storyteller project. Click to start tracking a folder.',
        command: COMMANDS.START,
        warning: true
    },
    MARKER_BUTTON: {
        text: '$(bookmark) Add Marker',
        tooltip: 'Drop a named marker (checkpoint) at this point in the recording so viewers can jump back to it',
        command: COMMANDS.ADD_MARKER
    }
};

/**
 * User-Facing Messages
 */
const MESSAGES = {
    // Info messages
    OPEN_FOLDER_REQUIRED: 'You must open a folder to use Storyteller.',
    HOW_TO_START: "You can use Storyteller by selecting 'Storyteller: Start Tracking This Project' from the command palette or clicking the 'Start Storyteller' button below.",
    PLAYBACK_SERVER_STARTED: 'Storyteller Playback Server',
    RECONCILE_NEEDED: "There were some changes to the project when Storyteller wasn't active. In a moment you will be prompted to resolve the discrepancies.",
    RECONCILE_COMPLETE: 'Reconcile complete. Do you want to continue using Storyteller?',

    // Prompts
    DEVELOPER_PROMPT: "Enter developer info: 'Name @github-username' or 'Name @gitlab:username' or 'Name email@example.com' or 'Name https://...'",

    // Error messages
    ERROR_USERNAME_REQUIRED: 'A developer display name is required',
    ERROR_NO_DEVELOPER_CHOSEN: 'No developer was chosen',
    ERROR_NO_INACTIVE_DEVELOPERS: 'There are no inactive developers to add',
    ERROR_CANNOT_REMOVE_LAST_DEVELOPER: 'Cannot remove from a dev group with one developer',
    ERROR_UNSUPPORTED_PLATFORM: 'Unsupported platform',

    // Reconciliation options
    MODIFIED_FILES_OPTIONS: [
        'Add the changes in the files to the history of this project',
        'Ignore the changes to the files'
    ],
    UNTRACKED_FILES_OPTIONS: [
        'Add the new files/dirs to the project',
        'Delete the new files/dirs'
    ],
    MISSING_FILES_OPTIONS: [
        'Add the missing files/dirs back to the project',
        'Leave the missing files/dirs out of the project'
    ],
    CONTINUE_OPTIONS: [
        'Continue using Storyteller',
        'Stop using Storyteller'
    ],
    YES_NO_OPTIONS: ['Yes', 'No'],

    // Book-related messages
    BOOK_TITLE_PROMPT: 'Enter the book title',
    BOOK_AUTHOR_PROMPT: "Enter author(s): 'Name @github-username' or 'Name @gitlab:username' or 'Name email@example.com' (comma-separated)",
    BOOK_SLUG_PROMPT: 'Enter a directory name for the book (lowercase, no spaces)',
    BOOK_AI_URL_PROMPT: 'Enter AI API URL for the book (optional, press Enter to skip)',
    BOOK_CREATED: 'Book created successfully',
    BOOK_SELECT_PROMPT: 'Select a book folder',
    BOOK_CHAPTER_PROMPT: 'Enter chapter title (or select existing)',
    BOOK_PLAYBACK_TITLE_PROMPT: 'Enter playback title',
    BOOK_PLAYBACK_ADDED: 'Playback added to book successfully',
    BOOK_INDEX_REGENERATED: 'Book index regenerated successfully',
    BOOK_PLAYBACK_DELETED: 'Playback deleted from book',
    BOOK_AI_URL_UPDATED: 'AI API URL updated successfully',
    ERROR_BOOK_NOT_FOUND: 'book.json not found in selected folder',
    ERROR_BOOK_INVALID: 'Invalid book.json structure',
    ERROR_NO_PLAYBACKS: 'No playbacks found in this book',
    ERROR_STORYTELLER_REQUIRED: 'An active Storyteller project is required to add playbacks',

    // Standalone playback export messages
    STANDALONE_SLUG_PROMPT: 'Enter a directory name for the playback (lowercase, no spaces)',
    STANDALONE_AI_URL_PROMPT: 'Enter AI API URL (optional, press Enter to skip)',
    STANDALONE_CREATED: 'Standalone playback exported successfully',

    // Import playback messages
    IMPORT_URL_PROMPT: 'Enter the URL of the published playback (e.g., https://user.github.io/book/playbacks/hello/)',
    IMPORT_LOCALHOST_ERROR: 'Cannot import from localhost. Please provide a public URL.',
    IMPORT_FETCH_ERROR: 'Failed to fetch playback data from URL',
    IMPORT_PARSE_ERROR: 'Failed to parse playback data. The URL may not point to a valid Storyteller playback.',
    IMPORT_SUCCESS: 'Playback imported successfully',
    IMPORT_AUTHOR_PROMPT: "Enter your name as the importing author: 'Name @github-username' or 'Name @gitlab:username' or 'Name email@example.com'",
    IMPORT_DESTINATION_PROMPT: 'Choose where to create the imported playback folder',
    IMPORT_ACTIVE_PROJECT_WARNING: 'There is an active Storyteller project in this workspace. The import will create a new folder.',
    IMPORT_FOLDER_PROMPT: 'Enter a folder name for the imported playback'
};

/**
 * Platform Commands for Opening Browser
 */
const BROWSER_COMMANDS = {
    darwin: 'open',
    win32: 'explorer.exe',
    linux: 'xdg-open'
};

/**
 * Zip Compression Settings
 */
const ZIP_OPTIONS = {
    streamFiles: true,
    compression: 'DEFLATE',
    compressionOptions: {
        level: 9
    }
};

module.exports = {
    STORYTELLER_DIR,
    PLAYBACK_SERVER_PORT,
    getPlaybackUrl,
    getPlaybackIndexUrl,
    getPlaybackCommentUrl,
    MOVE_DETECTION_WINDOW_MS,
    STATUS_BAR_MESSAGE_TIMEOUT_MS,
    STARTUP_DELAY_MS,
    IGNORE_FILE_DEBOUNCE_MS,
    PROJECT_ZIP_NAME,
    PLAYBACK_ZIP_NAME,
    CONFIG_NAMESPACE,
    PROJECT_FOLDER_PATTERN,
    CONFIG_OPENAI_API_KEY,
    COMMANDS,
    STATUS_BAR,
    MESSAGES,
    BROWSER_COMMANDS,
    ZIP_OPTIONS,
    IGNORE_FILE_DOCS_URL
};