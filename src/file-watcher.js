const vscode = require('vscode');
const path = require('path');
const fs = require('fs');

const { STORYTELLER_DIR, MOVE_DETECTION_WINDOW_MS, PROJECT_FOLDER_PATTERN } = require('./constants');

/**
 * Tracks pending create events to detect moves/renames
 * Key: file path, Value: { timestamp, timeout }
 */
const pendingCreates = new Map();

/**
 * Reference to shared state
 */
let sharedState = null;

/**
 * Clipboard data for tracking copy/paste operations
 */
const clipboardData = {
    text: '',
    eventIds: [],
    activePaste: false,
    //when the paste command was run (the flag only counts for a moment)
    pasteTime: 0
};

//how long after the paste command a text change can still be that paste
const PASTE_WINDOW_MS = 1000;

/**
 * Initializes file system watcher and text change handlers
 * @param {vscode.ExtensionContext} context 
 * @param {Object} state - Shared extension state
 */
function initializeFileWatcher(context, state) {
    //only set up the watchers once, they serve every project in the window
    if (sharedState) return;
    sharedState = state;
    
    // Watch for text changes in editors
    context.subscriptions.push(
        vscode.workspace.onDidChangeTextDocument(handleTextEditorChange)
    );
    
    // Watch for file/directory creates and deletes
    const fsWatcher = vscode.workspace.createFileSystemWatcher('**/*', false, true, false);
    
    context.subscriptions.push(fsWatcher.onDidCreate(handleCreate));
    context.subscriptions.push(fsWatcher.onDidDelete(handleDelete));
    context.subscriptions.push(fsWatcher);
}

/*****************************************************************************
 * File System Event Handlers
 *****************************************************************************/

/**
 * Handles file/directory create events
 *
 * A create event might be:
 * - A new file/directory created
 * - The destination of a move operation (create followed by delete)
 * - The destination of a rename operation (create followed by delete)
 *
 * We store the create and wait briefly to see if a corresponding delete arrives.
 */
function handleCreate(createEvent) {
    const fileDirPath = createEvent.fsPath;
    
    //ignore creates in .storyteller directory
    if (isInStorytellerDir(fileDirPath)) return;

    //a new 'project...' folder in the workspace gets its own Storyteller project
    maybeStartProjectForNewFolder(fileDirPath);

    //only track creates inside a Storyteller project
    if (!sharedState.getProjectForPath(fileDirPath)) return;
    
    //clear any existing timeout for this path
    //this would happen if the same file is created multiple times quickly, like in tests, we want to only track the latest create
    if (pendingCreates.has(fileDirPath)) {
        clearTimeout(pendingCreates.get(fileDirPath).timeout);
    }
    
    //set up timeout to handle as real create if no delete follows
    //this code executes after the detection window
    const timeoutId = setTimeout(() => {
        if (pendingCreates.has(fileDirPath)) {
            //no delete in the detection window so this is a real create
            //remove the path from pending creates
            pendingCreates.delete(fileDirPath);
            processRealCreate(fileDirPath);
        }
    }, MOVE_DETECTION_WINDOW_MS);
    
    //store the pending create in the map so that it can be matched with a delete in the timeout above
    pendingCreates.set(fileDirPath, {
        timestamp: Date.now(),
        timeout: timeoutId
    });
}

/**
 * Handles file/directory delete events
 * 
 * A delete event might be:
 * - A file/directory actually deleted
 * - The source of a move operation (create followed by delete)
 * - The source of a rename operation (create followed by delete)
 * 
 * We check if there's a recent create that pairs with this delete.
 */
function handleDelete(deleteEvent) {
    const deletedPath = deleteEvent.fsPath;
    
    //ignore deletes in .storyteller directory
    if (isInStorytellerDir(deletedPath)) return;

    //only deletes inside a Storyteller project matter
    const project = sharedState.getProjectForPath(deletedPath);
    if (!project) return;

    //the project folder itself was deleted or renamed, so stop tracking it
    if (deletedPath === project.dir) {
        sharedState.stopProject(project);
        return;
    }
    
    // Look for a pending create that could be paired with this delete
    // Only a delete of a path we track can be the source of a move/rename, and
    // the create must be in the same project (a file moved between projects is
    // a delete in one and a create in the other).
    // Otherwise an unrelated delete (temp file, ignored file) would swallow a new file's create.
    const matchedCreatePath = isTrackedPath(project, deletedPath) ? findMatchingCreate(project) : null;
    
    //if there is a matching create event, then it's a move/rename
    if (matchedCreatePath) {
        //this is a move or rename
        const data = pendingCreates.get(matchedCreatePath);
        //clear the timeout and remove from pending creates
        clearTimeout(data.timeout);
        pendingCreates.delete(matchedCreatePath);
        //process the move/rename by creating a new filesystem event
        if (!processMoveOrRename(project, deletedPath, matchedCreatePath)) {
            //move/rename failed, so record the destination as a new file instead of losing it
            processRealCreate(matchedCreatePath);
        }
    } else { //there is no matching create event
        //this is a real delete
        processRealDelete(project, deletedPath);
    }
}

/**
 * Finds the oldest pending create within the detection window
 * @returns {string|null} Path of matching create, or null
 */
function findMatchingCreate(project) {
    let matchedPath = null;
    let oldestTimestamp = Infinity;
    const now = Date.now();
    
    //check all pending creates for one within the detection window
    for (const [createPath, data] of pendingCreates) {
        //only a create in the same project can be the other half of a move/rename
        if (sharedState.getProjectForPath(createPath) !== project) continue;

        const age = now - data.timestamp;
        
        //if within detection window and older than current oldest, select it
        if (age < MOVE_DETECTION_WINDOW_MS && data.timestamp < oldestTimestamp) {
            oldestTimestamp = data.timestamp;
            matchedPath = createPath;
        }
    }
    
    return matchedPath;
}

/**
 * Processes a confirmed new file/directory creation
 */
function processRealCreate(fileDirPath) {
    try {
        const project = sharedState.getProjectForPath(fileDirPath);
        //the project could have been stopped during the detection window
        if (!project) return;
        const projectManager = project.projectManager;

        const stats = fs.statSync(fileDirPath);

        //the project's own folder is the root, it is already tracked
        if (fileDirPath === project.dir) return;

        if (stats.isFile()) {
            projectManager.createFile(fileDirPath);
        } else if (stats.isDirectory()) {
            projectManager.createDirectory(fileDirPath);
        }
    } catch (err) {
        console.error('Error processing create:', err);
    }
}

/**
 * Processes a confirmed file/directory deletion
 */
function processRealDelete(project, fileDirPath) {
    try {
        project.projectManager.deleteFileOrDirectory(fileDirPath);
    } catch (err) {
        console.error('Error processing delete:', err);
    }
}

/**
 * Processes a move or rename operation
 * @param {string} oldPath - Original path (from delete event)
 * @param {string} newPath - New path (from create event)
 */
function processMoveOrRename(project, oldPath, newPath) {
    try {
        const projectManager = project.projectManager;
        const stats = fs.statSync(newPath);
        const parsedOld = path.parse(oldPath);
        const parsedNew = path.parse(newPath);
        
        const sameParent = parsedOld.dir === parsedNew.dir;
        const differentName = parsedOld.base !== parsedNew.base;
        const isRename = sameParent && differentName;
        
        if (stats.isFile()) {
            if (isRename) {
                projectManager.renameFile(oldPath, newPath);
            } else {
                projectManager.moveFile(oldPath, newPath);
            }
        } else if (stats.isDirectory()) {
            if (isRename) {
                projectManager.renameDirectory(oldPath, newPath);
            } else {
                projectManager.moveDirectory(oldPath, newPath);
            }
        }
        return true;
    } catch (err) {
        console.error('Error processing move/rename:', err);
        return false;
    }
}

/**
 * Checks if a path is inside a .storyteller directory (of any project)
 */
function isInStorytellerDir(filePath) {
    return filePath.split(path.sep).includes(STORYTELLER_DIR);
}

/**
 * Checks whether the project currently tracks a file or directory at this path
 */
function isTrackedPath(project, p) {
    const pm = project.projectManager;
    const fsm = pm.fileSystemManager;
    try {
        fsm.getFileInfoFromFilePath(pm.pathHelper.normalizeFilePath(p));
        return true;
    } catch (e) { /* not a tracked file */ }
    try {
        fsm.getDirInfoFromDirPath(pm.pathHelper.normalizeDirPath(p));
        return true;
    } catch (e) { /* not a tracked directory */ }
    return false;
}

/**
 * If a new folder named 'project...' appeared directly inside a workspace
 * folder, start a Storyteller project for it. Other folders are opt-in.
 */
function maybeStartProjectForNewFolder(folderPath) {
    const workspaceFolders = vscode.workspace.workspaceFolders || [];
    const isDirectChild = workspaceFolders.some(folder => path.dirname(folderPath) === folder.uri.fsPath);
    if (!isDirectChild || !PROJECT_FOLDER_PATTERN.test(path.basename(folderPath))) return;

    try {
        if (!fs.statSync(folderPath).isDirectory()) return;
    } catch (err) {
        return; //already gone
    }
    sharedState.autoStartProject(folderPath);
}

/*****************************************************************************
 * Text Editor Change Handler
 *****************************************************************************/

/**
 * Handles text changes in the editor
 */
function handleTextEditorChange(event) {
    //a paste command is only for the text change that it causes. This is used
    //up by the first change anywhere (even in a file that isn't tracked) so it
    //can't be left over and mislabel text typed later as a paste.
    const isPaste = takeActivePaste();

    const filePath = event.document.fileName;

    // Only track changes in a file that belongs to a Storyteller project
    const project = sharedState.getProjectForPath(filePath);
    if (!project) return;

    // Ignore changes in .storyteller directory
    if (isInStorytellerDir(filePath)) return;

    for (const change of event.contentChanges) {
        processChange(project.projectManager, filePath, change, isPaste);
    }
}

/**
 * Returns true if the paste command was just run and clears the flag
 */
function takeActivePaste() {
    const isPaste = clipboardData.activePaste && (Date.now() - clipboardData.pasteTime) < PASTE_WINDOW_MS;
    clipboardData.activePaste = false;
    return isPaste;
}

/**
 * Processes a single text change
 * @param {string} filePath - Path to the file being edited
 * @param {Object} change - VS Code change object
 */
function processChange(projectManager, filePath, change, isPaste) {
    const isDelete = change.text.length === 0;
    const hasSelectedText = change.rangeLength > 0;
    
    if (isDelete) {
        // Pure deletion
        processDelete(projectManager, filePath, change);
    } else {
        // Insert (possibly replacing selected text)
        if (hasSelectedText) {
            // First delete the selected text
            processDelete(projectManager, filePath, change);
        }
        processInsert(projectManager, filePath, change, isPaste);
    }
}

/**
 * Processes a text deletion
 */
function processDelete(projectManager, filePath, change) {
    const numCharacters = change.rangeLength;
    const startLine = change.range.start.line;
    const startColumn = change.range.start.character;
    
    projectManager.handleDeletedText(
        filePath, 
        startLine, 
        startColumn, 
        numCharacters
    );
}

/**
 * Processes a text insertion
 */
function processInsert(projectManager, filePath, change, isPaste) {
    const newText = change.text;
    const startLine = change.range.start.line;
    const startColumn = change.range.start.character;
    
    let pastedInsertEventIds = [];
    
    if (isPaste) {
        pastedInsertEventIds = getPastedEventIds(newText);
    }
    
    projectManager.handleInsertedText(
        filePath, 
        newText, 
        startLine, 
        startColumn, 
        pastedInsertEventIds
    );
}

/**
 * Gets event IDs for pasted text
 * @param {string} newText - The inserted text
 * @returns {Array} Array of event IDs or 'other' markers
 */
function getPastedEventIds(newText) {
    if (newText === clipboardData.text) {
        // Paste matches our tracked clipboard
        return clipboardData.eventIds;
    }
    
    // Paste from external source
    clipboardData.text = '';
    clipboardData.eventIds = [];
    
    return newText.split('').map(() => 'other');
}

/*****************************************************************************
 * Clipboard Functions (for use by clipboard.js)
 *****************************************************************************/

/**
 * Sets clipboard data when text is copied/cut
 * @param {string} text - Copied text
 * @param {Array} eventIds - Event IDs for each character
 */
function setClipboardData(text, eventIds) {
    clipboardData.text = text;
    clipboardData.eventIds = eventIds;
}

/**
 * Marks that a paste operation is active
 */
function setActivePaste() {
    clipboardData.activePaste = true;
    clipboardData.pasteTime = Date.now();
}

/**
 * Gets current clipboard data
 * @returns {Object} Clipboard data object
 */
function getClipboardData() {
    return { ...clipboardData };
}

/**
 * Clears pending creates (useful for cleanup/testing)
 */
function clearPendingCreates() {
    for (const [, data] of pendingCreates) {
        clearTimeout(data.timeout);
    }
    pendingCreates.clear();
}

module.exports = {
    initializeFileWatcher,
    setClipboardData,
    setActivePaste,
    getClipboardData,
    clearPendingCreates
};