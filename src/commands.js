const vscode = require('vscode');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const { COMMANDS, STATUS_BAR, MESSAGES, BROWSER_COMMANDS, PLAYBACK_SERVER_PORT, getPlaybackIndexUrl, getPlaybackCommentUrl, STATUS_BAR_MESSAGE_TIMEOUT_MS, IGNORE_FILE_DOCS_URL } = require('./constants');
const { updateStatusBar } = require('./status-bar');
const { zipProject, zipViewablePlayback } = require('./zip');
const { createNewBook, addPlaybackToBook, regenerateBookIndex, deletePlaybackFromBook, setAiApiUrl, exportStandalonePlayback } = require('./book');
const { importPlaybackFromUrl } = require('./import');

//remembers the developer info entered for the first project
const LAST_DEVELOPER_INFO_KEY = 'storyteller.lastDeveloperInfo';

/**
 * Registers all Storyteller commands
 * @param {vscode.ExtensionContext} context
 * @param {Object} state - Shared extension state
 */
function registerCommands(context, state) {
    const commands = [
        [COMMANDS.START, () => startStoryteller(state)],
        [COMMANDS.STOP, () => stopStoryteller(state)],
        [COMMANDS.PLAYBACK_NO_COMMENT, () => startPlaybackNoComment(state)],
        [COMMANDS.PLAYBACK_TO_COMMENT, () => startPlaybackToMakeAComment(state)],
        [COMMANDS.ADD_MARKER, () => addMarker(state)],
        [COMMANDS.STATE, () => storytellerState(state)],
        [COMMANDS.CURRENT_DEVELOPERS, () => currentActiveDevelopers(state)],
        [COMMANDS.CREATE_DEVELOPER, () => createNewDeveloper(state)],
        [COMMANDS.ADD_DEVELOPERS, () => addDevelopersToActiveGroup(state)],
        [COMMANDS.REMOVE_DEVELOPERS, () => removeDevelopersFromActiveGroup(state)],
        [COMMANDS.ZIP_PROJECT, () => zipProject(state)],
        [COMMANDS.ZIP_PLAYBACK, () => zipViewablePlayback(state)],
        [COMMANDS.PREVIEW_PERFECT, () => previewPerfectProgrammer(state)],
        [COMMANDS.REPLACE_PERFECT, () => replaceWithPerfectProgrammer(state)],
        [COMMANDS.PLAYBACK_SELECTED, () => playbackSelectedText(state)],
        [COMMANDS.CREATE_IGNORE_FILE, () => createIgnoreFile(state)],
        [COMMANDS.DELETE_FILE_HISTORY, () => deleteFileHistory(state)],
        [COMMANDS.CREATE_BOOK, () => createNewBook(state, context)],
        [COMMANDS.ADD_PLAYBACK_TO_BOOK, () => addPlaybackToBook(state, context)],
        [COMMANDS.REGENERATE_BOOK_INDEX, () => regenerateBookIndex(state, context)],
        [COMMANDS.DELETE_PLAYBACK_FROM_BOOK, () => deletePlaybackFromBook(state, context)],
        [COMMANDS.SET_AI_API_URL, () => setAiApiUrl(state, context)],
        [COMMANDS.EXPORT_STANDALONE_PLAYBACK, () => exportStandalonePlayback(state, context)],
        [COMMANDS.IMPORT_PLAYBACK_FROM_URL, () => importPlaybackFromUrl(state, context)]
    ];

    //commands that act on one project (the one being edited, or one the user picks)
    const commandsForAProject = new Set([
        COMMANDS.STOP,
        COMMANDS.PLAYBACK_NO_COMMENT,
        COMMANDS.PLAYBACK_TO_COMMENT,
        COMMANDS.ADD_MARKER,
        COMMANDS.STATE,
        COMMANDS.CURRENT_DEVELOPERS,
        COMMANDS.CREATE_DEVELOPER,
        COMMANDS.ADD_DEVELOPERS,
        COMMANDS.REMOVE_DEVELOPERS,
        COMMANDS.ZIP_PROJECT,
        COMMANDS.ZIP_PLAYBACK,
        COMMANDS.PREVIEW_PERFECT,
        COMMANDS.REPLACE_PERFECT,
        COMMANDS.PLAYBACK_SELECTED,
        COMMANDS.DELETE_FILE_HISTORY,
        COMMANDS.ADD_PLAYBACK_TO_BOOK,
        COMMANDS.EXPORT_STANDALONE_PLAYBACK
    ]);

    for (const [commandId, handler] of commands) {
        const wrappedHandler = commandsForAProject.has(commandId) ?
            async () => {
                //make sure there is a project to act on (ask if there are several)
                if (await state.ensureProject()) {
                    return handler();
                }
            } : handler;
        context.subscriptions.push(vscode.commands.registerCommand(commandId, wrappedHandler));
    }
}

/*****************************************************************************
 * Core Commands
 *****************************************************************************/

/**
 * Starts Storyteller in the current workspace
 */
async function startStoryteller(state) {
    //an open workspace is required to start Storyteller
    if (!vscode.workspace.workspaceFolders) {
        promptAboutStoryteller(true);
        return;
    }

    //import here to avoid circular dependency, since extension.js imports commands.js 
    const { startNewProject, listUntrackedFolders } = require('../extension');

    //folders that are not tracked yet
    const folders = listUntrackedFolders();
    if (folders.length === 0) {
        vscode.window.showInformationMessage('Every folder here is already being tracked by Storyteller.');
        return;
    }

    //suggest the folder that contains the file being edited
    const activeFile = vscode.window.activeTextEditor ? vscode.window.activeTextEditor.document.fileName : '';
    const choices = folders.map(folder => ({
        label: folder.isRoot ? `$(root-folder) ${folder.label} (the whole workspace folder)` : `$(folder) ${folder.label}`,
        description: activeFile.startsWith(folder.dir + path.sep) ? 'contains the open file' : '',
        folder
    }));
    choices.sort((a, b) => (b.description ? 1 : 0) - (a.description ? 1 : 0));

    const picked = await vscode.window.showQuickPick(choices, {
        placeHolder: 'Which folder should Storyteller track? (Folders named project... start automatically)'
    });
    if (!picked) return;

    await startNewProject(picked.folder.dir);
}

/**
 * Stops Storyteller tracking
 */
function stopStoryteller(state) {
    //import here to avoid circular dependency, since extension.js imports commands.js
    const { stopProject } = require('../extension');
    stopProject(state.currentProject);
}

/**
 * Shows current Storyteller state
 */
function storytellerState(state) {
    //if the project is not active, prompt how to start Storyteller
    if (!state.isActive || !state.projectManager) {
        promptAboutStoryteller(true);
        return;
    }
    
    //show active developers and workspace path
    try {
        const activeDevs = state.projectManager.getActiveDevelopers();
        const devStrings = formatDeveloperList(activeDevs);
        const projectPath = state.currentProject.dir;
        
        vscode.window.showInformationMessage(`Storyteller is active in ${projectPath}. Active developers: ${devStrings}`);
    } catch (err) {
        console.error('Error in storytellerState:', err);
    }
}

/*****************************************************************************
 * Playback Commands
 *****************************************************************************/

/**
 * Starts a playback from the beginning
 */
function startPlaybackNoComment(state) {
    if (state.isActive) {
        startPlayback(state, false);
    } else {
        promptAboutStoryteller(true);
    }
}

/**
 * Drops a named marker (checkpoint) at the current point in the recording.
 * Viewers see it in the playback's Checkpoints tab and on the slider.
 */
async function addMarker(state) {
    if (!state.isActive) {
        promptAboutStoryteller(true);
        return;
    }

    const label = await vscode.window.showInputBox({
        prompt: 'Name this marker (a checkpoint viewers can jump back to)',
        placeHolder: 'e.g. Finished the login form'
    });

    //undefined means the user cancelled
    if (label === undefined) return;

    const marker = state.projectManager.addMarker(label.trim() || 'Marker');
    if (marker) {
        vscode.window.setStatusBarMessage(`$(bookmark) Marker added: ${marker.label}`, STATUS_BAR_MESSAGE_TIMEOUT_MS);
    } else {
        vscode.window.showInformationMessage('Nothing has been recorded yet, so there is nothing to mark.');
    }
}

/**
 * Starts a playback at the end for adding comments
 */
function startPlaybackToMakeAComment(state) {
    if (state.isActive) {
        startPlayback(state, true);
    } else {
        promptAboutStoryteller(true);
    }
}

/**
 * Starts a playback in the browser
 * @param {Object} state - Shared extension state
 * @param {boolean} forAddingComments - If true, starts at end for commenting
 */
async function startPlayback(state, forAddingComments) {
    const project = state.currentProject;
    if (!project) return;
    
    //only one playback is served at a time, this switches to this project's
    //(the port is the first free one from PLAYBACK_SERVER_PORT up)
    const port = await state.activatePlaybackServer(project);
    if (!port) {
        vscode.window.showErrorMessage(`Storyteller could not start the playback server (no free port from ${PLAYBACK_SERVER_PORT} up).`);
        return;
    }

    //display status bar message
    vscode.window.setStatusBarMessage(`${MESSAGES.PLAYBACK_SERVER_STARTED} at localhost:${port} (${project.name})`, STATUS_BAR_MESSAGE_TIMEOUT_MS);
    //start the playback in the browser 
    openPlaybackInBrowser(forAddingComments, port);
}

/**
 * Opens the playback in the system browser
 * @param {boolean} forAddingComments - If true, opens comment URL
 */
function openPlaybackInBrowser(forAddingComments, port) {
    //process comes from Node.js environment
    const command = BROWSER_COMMANDS[process.platform];
    
    //if there is an unsupported platform
    if (!command) {
        console.error(`${MESSAGES.ERROR_UNSUPPORTED_PLATFORM}: ${process.platform}`);
        vscode.window.showErrorMessage(`${MESSAGES.ERROR_UNSUPPORTED_PLATFORM}: ${process.platform}`);
        return;
    }
    
    //determine URL to open
    const url = forAddingComments ? getPlaybackCommentUrl(port) : getPlaybackIndexUrl(port);
    spawn(command, [url]);
}

/**
 * Preview with perfect programmer mode (no changes made to the history)
 */
async function previewPerfectProgrammer(state) {
    if (!state.isActive) {
        promptAboutStoryteller(true);
        return;
    }
    //ask user if they want to use perfect programmer reordering
    const selection = await vscode.window.showQuickPick(MESSAGES.YES_NO_OPTIONS, { placeHolder: "Use 'perfect programmer' reordering?" });
    const usePerfectProgrammer = selection === MESSAGES.YES_NO_OPTIONS[0];
    state.projectManager.setNextPlaybackPerfectProgrammer(usePerfectProgrammer);
    //start playback 
    startPlayback(state, false);
}

/**
 * Replace history with perfect programmer version (modifies the history)
 */
async function replaceWithPerfectProgrammer(state) {
    if (!state.isActive) {
        promptAboutStoryteller(true);
        return;
    }
    //ask user if they want to use perfect programmer reordering
    const usePerfect = await vscode.window.showQuickPick(MESSAGES.YES_NO_OPTIONS, { placeHolder: "Use 'perfect programmer' reordering?" });
    //confirm that they want to replace the history
    const confirm = await vscode.window.showQuickPick(
        MESSAGES.YES_NO_OPTIONS, 
        { placeHolder: "Are you sure you want to replace the project's history? This cannot be undone." }
    );
    //if confirmed, replace the history
    if (confirm === MESSAGES.YES_NO_OPTIONS[0]) {
        const usePerfectProgrammer = usePerfect === MESSAGES.YES_NO_OPTIONS[0];
        state.projectManager.replaceEventsCommentsWithPerfectProgrammerData(usePerfectProgrammer);
    }
}

/**
 * Playback history of selected text
 */
function playbackSelectedText(state) {
    if (!state.isActive) {
        promptAboutStoryteller(true);
        return;
    }
    
    //get events for current selection and tell the project manager to use them for next playback
    const selectedEvents = getCurrentSelectionEvents(state);
    state.projectManager.setNextPlaybackSelectedText(selectedEvents);
    startPlayback(state, false);
}

/**
 * Gets insert events for currently selected text
 */
function getCurrentSelectionEvents(state) {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return [];
    
    const selection = editor.selection;
    if (selection.isEmpty) return [];
    if (selection.start.isEqual(selection.end)) return [];
    
    //get the file info from the Storyteller project manager
    const filePath = state.projectManager.pathHelper.normalizeFilePath(editor.document.fileName);
    //get the file which contains the events currently in the editor
    const file = state.projectManager.fileSystemManager.getFileInfoFromFilePath(filePath);
    
    //get the events for the selection range
    return file.getInsertEventsByPos(
        selection.start.line, 
        selection.start.character, 
        selection.end.line, 
        selection.end.character
    );
}

/*****************************************************************************
 * Developer Commands
 *****************************************************************************/

/**
 * Shows currently active developers
 */
function currentActiveDevelopers(state) {
    if (!state.isActive) {
        promptAboutStoryteller(true);
        return;
    }
    
    try {
        const activeDevs = state.projectManager.getActiveDevelopers();
        const devStrings = formatDeveloperList(activeDevs);
        
        vscode.window.showInformationMessage(`Active developers: ${devStrings}`);
    } catch (err) {
        console.error('Error in currentActiveDevelopers:', err);
    }
}

/**
 * Registers a new developer in the system (without adding to active group)
 */
async function createNewDeveloper(state) {
    if (!state.isActive) {
        promptAboutStoryteller(true);
        return;
    }

    try {
        const devInfo = await promptForDeveloperInfo();

        if (devInfo) {
            const wasCreated = await state.projectManager.registerDeveloper(devInfo.userName, devInfo.email, devInfo.platform, devInfo.platformUsername, devInfo.websiteUrl);

            if (wasCreated) {
                // Prompt to add to active group
                const addToActive = await vscode.window.showQuickPick(
                    ['Yes, add to active group', 'No, keep inactive'],
                    { placeHolder: `Developer "${devInfo.userName}" registered. Add to active group?` }
                );

                if (addToActive === 'Yes, add to active group') {
                    state.projectManager.addDevelopersToActiveGroupByUserName([devInfo.userName]);

                    const activeDevs = state.projectManager.getActiveDevelopers();
                    const devStrings = formatDeveloperList(activeDevs);
                    vscode.window.showInformationMessage(`Active developers: ${devStrings}`);
                } else {
                    vscode.window.showInformationMessage(
                        `Developer "${devInfo.userName}" registered (inactive).`
                    );
                }
            } else {
                vscode.window.showInformationMessage(
                    `Developer "${devInfo.userName}" already exists.`
                );
            }
        } else {
            currentActiveDevelopers(state);
        }
    } catch (err) {
        vscode.window.showErrorMessage(`Error registering developer: ${err.message || err}`);
    }
}

/**
 * Creates the first developer for a new project (replaces anonymous)
 */
async function createFirstDeveloper(projectManager, context) {
    try {
        //a person is asked who they are once, then each new project reuses it
        let devInfo = context ? context.globalState.get(LAST_DEVELOPER_INFO_KEY) : null;
        if (!devInfo) {
            devInfo = await promptForDeveloperInfo();
            if (devInfo && context) {
                await context.globalState.update(LAST_DEVELOPER_INFO_KEY, devInfo);
            }
        }

        if (devInfo) {
            await projectManager.replaceAnonymousDeveloperWithNewDeveloper(devInfo.userName, devInfo.email, devInfo.platform, devInfo.platformUsername, devInfo.websiteUrl);
        }
    } catch (err) {
        vscode.window.showErrorMessage(`Error adding developer: ${err.message || err}`);
    }
}

/**
 * Adds an inactive developer to the active group
 */
async function addDevelopersToActiveGroup(state) {
    if (!state.isActive) {
        promptAboutStoryteller(true);
        return;
    }

    try {
        const inactiveDevs = state.projectManager.getInactiveDevelopers();

        if (inactiveDevs.length === 0) {
            vscode.window.showErrorMessage(MESSAGES.ERROR_NO_INACTIVE_DEVELOPERS);
            return;
        }

        const activeDevs = state.projectManager.getActiveDevelopers();
        const activeDevStrings = formatDeveloperList(activeDevs);
        const inactiveDevStrings = inactiveDevs.map(dev => formatSingleDeveloper(dev));

        const selected = await vscode.window.showQuickPick(inactiveDevStrings, {
            placeHolder: `Choose a developer to add. Currently active: ${activeDevStrings}`
        });

        if (!selected) {
            vscode.window.showErrorMessage(MESSAGES.ERROR_NO_DEVELOPER_CHOSEN);
            return;
        }

        const userName = extractUserNameFromSelection(selected);
        if (userName) {
            state.projectManager.addDevelopersToActiveGroupByUserName([userName]);

            const updatedDevs = state.projectManager.getActiveDevelopers();
            const updatedStrings = formatDeveloperList(updatedDevs);

            vscode.window.showInformationMessage(
                `${selected} added to active group. Active developers: ${updatedStrings}`
            );
        }
    } catch (err) {
        console.error('Error adding developer to active group:', err);
    }
}

/**
 * Removes a developer from the active group
 */
async function removeDevelopersFromActiveGroup(state) {
    if (!state.isActive) {
        promptAboutStoryteller(true);
        return;
    }

    try {
        const activeDevs = state.projectManager.getActiveDevelopers();

        if (activeDevs.length <= 1) {
            vscode.window.showErrorMessage(MESSAGES.ERROR_CANNOT_REMOVE_LAST_DEVELOPER);
            return;
        }

        const activeDevStrings = activeDevs.map(dev => formatSingleDeveloper(dev));

        const selected = await vscode.window.showQuickPick(activeDevStrings, {
            placeHolder: 'Choose a developer to remove from the active group'
        });

        if (!selected) {
            vscode.window.showErrorMessage(MESSAGES.ERROR_NO_DEVELOPER_CHOSEN);
            return;
        }

        const userName = extractUserNameFromSelection(selected);
        if (userName) {
            state.projectManager.removeDevelopersFromActiveGroupByUserName([userName]);

            const updatedDevs = state.projectManager.getActiveDevelopers();
            const updatedStrings = formatDeveloperList(updatedDevs);

            vscode.window.showInformationMessage(
                `${selected} removed. Active developers: ${updatedStrings}`
            );
        }
    } catch (err) {
        console.error('Error removing developer from active group:', err);
    }
}

/*****************************************************************************
 * Ignore File Command
 *****************************************************************************/

/**
 * Creates a template st-ignore.json file for one project or shared by all projects
 */
async function createIgnoreFile(state) {
    if (!vscode.workspace.workspaceFolders) {
        vscode.window.showErrorMessage(MESSAGES.OPEN_FOLDER_REQUIRED);
        return;
    }

    //the ignore file goes in the project being edited, or in the workspace folder
    //to share the rules with every project in it
    const workspaceFolderPath = vscode.workspace.workspaceFolders[0].uri.fsPath;
    let workspacePath = workspaceFolderPath;
    if (state.currentProject && state.currentProject.dir !== workspaceFolderPath) {
        const projectChoice = `Only for ${state.currentProject.name}`;
        const sharedChoice = 'Shared by every project in this folder';
        const choice = await vscode.window.showQuickPick(
            [sharedChoice, projectChoice],
            { placeHolder: 'Where should the ignore rules apply?' }
        );
        if (!choice) return;
        workspacePath = choice === projectChoice ? state.currentProject.dir : workspaceFolderPath;
    }
    const ignoreFilePath = path.join(workspacePath, 'st-ignore.json');

    //check if file already exists
    if (fs.existsSync(ignoreFilePath)) {
        const overwrite = await vscode.window.showQuickPick(
            MESSAGES.YES_NO_OPTIONS,
            { placeHolder: 'st-ignore.json already exists. Overwrite it?' }
        );

        if (overwrite !== MESSAGES.YES_NO_OPTIONS[0]) {
            return;
        }
    }

    const template = {
        ignoredFileExtensions: [".an-extension-here"],
        ignoredFiles: ["a-file-name-here.txt", "another-file-name-here.txt"],
        ignoredDirectories: ["/a-directory-name-here"]
    };

    try {
        fs.writeFileSync(ignoreFilePath, JSON.stringify(template, null, 4), 'utf8');

        //open the file in the editor
        const document = await vscode.workspace.openTextDocument(ignoreFilePath);
        await vscode.window.showTextDocument(document);

        const selection = await vscode.window.showInformationMessage(
            'Created st-ignore.json. Add patterns to ignore files and directories. Click the button below for documentation.',
            'View Ignore File Documentation'
        );

        if (selection === 'View Ignore File Documentation') {
            vscode.env.openExternal(vscode.Uri.parse(IGNORE_FILE_DOCS_URL));
        }
    } catch (err) {
        vscode.window.showErrorMessage(`Failed to create st-ignore.json: ${err.message}`);
    }
}

/*****************************************************************************
 * Delete File History Command
 *****************************************************************************/

/**
 * Deletes all history (events and comments) for a selected file
 * and adds it to st-ignore.json
 */
async function deleteFileHistory(state) {
    if (!state.isActive) {
        promptAboutStoryteller(true);
        return;
    }

    //get all tracked files that are not deleted
    const allFiles = state.projectManager.fileSystemManager.allFiles;
    const fileItems = [];

    for (const fileId in allFiles) {
        const file = allFiles[fileId];
        if (!file.isDeleted) {
            fileItems.push({
                label: file.currentPath,
                fileId: fileId
            });
        }
    }

    if (fileItems.length === 0) {
        vscode.window.showInformationMessage('No tracked files found.');
        return;
    }

    //sort files alphabetically
    fileItems.sort((a, b) => a.label.localeCompare(b.label));

    //show file picker
    const selected = await vscode.window.showQuickPick(fileItems, {
        placeHolder: 'Select a file to delete its entire history'
    });

    if (!selected) return;

    //show confirmation
    const confirm = await vscode.window.showQuickPick(
        MESSAGES.YES_NO_OPTIONS,
        { placeHolder: `Delete all history for "${selected.label}"? This cannot be undone.` }
    );

    if (confirm !== MESSAGES.YES_NO_OPTIONS[0]) return;

    try {
        state.projectManager.deleteFileHistory(selected.fileId);
        vscode.window.showInformationMessage(
            `Deleted history for ${selected.label} and added to st-ignore.json`
        );
    } catch (err) {
        vscode.window.showErrorMessage(`Error: ${err.message}`);
    }
}

/*****************************************************************************
 * Helper Functions
 *****************************************************************************/

/**
 * Prompts user for developer info
 * @returns {Object|null} Object with userName and email, or null if cancelled
 */
async function promptForDeveloperInfo() {
    const input = await vscode.window.showInputBox({
        prompt: MESSAGES.DEVELOPER_PROMPT
    });
    
    if (!input || input.trim() === '') {
        return null;
    }
    
    return parseDeveloperInfo(input);
}

/**
 * Parses developer info string into object
 * Supports: 'Name', 'Name @username', 'Name @platform:username', 'Name email@example.com', 'Name https://...'
 * @param {string} devInfoString - Developer info string
 * @returns {Object} Object with userName, email, platform, platformUsername, and websiteUrl
 * @throws {Error} If name is missing
 */
function parseDeveloperInfo(devInfoString) {
    const trimmed = devInfoString.trim();
    const parts = trimmed.split(/\s+/);

    if (parts.length === 0 || trimmed === '') {
        throw new Error(MESSAGES.ERROR_USERNAME_REQUIRED);
    }

    const lastPart = parts[parts.length - 1];
    let userName, email = null, platform = null, platformUsername = null, websiteUrl = null;

    // Check if last part is a URL
    if (lastPart.startsWith('http://') || lastPart.startsWith('https://')) {
        websiteUrl = lastPart;
        parts.pop();
        userName = parts.join(' ');
    }
    // Check if last part is platform username (@username or @platform:username, without dot)
    else if (lastPart.startsWith('@') && !lastPart.includes('.')) {
        const platformPart = lastPart.substring(1); // Remove @

        // Check for platform:username format (e.g., @gitlab:username)
        if (platformPart.includes(':')) {
            const [platformName, username] = platformPart.split(':');
            platform = platformName;
            platformUsername = username;
        } else {
            // Default to github
            platform = 'github';
            platformUsername = platformPart;
        }

        parts.pop();
        userName = parts.join(' ');
    }
    // Check if last part is email (contains @ and .)
    else if (lastPart.includes('@') && lastPart.includes('.')) {
        email = lastPart;
        parts.pop();
        userName = parts.join(' ');
    }
    // Otherwise entire input is username
    else {
        userName = trimmed;
    }

    if (!userName) {
        throw new Error(MESSAGES.ERROR_USERNAME_REQUIRED);
    }

    return { userName, email, platform, platformUsername, websiteUrl };
}

/**
 * Extracts username from formatted developer string
 * Handles: "Name <email>", "Name (@github)", "Name"
 * @param {string} selection - Formatted developer string
 * @returns {string|null} Username or null if not found
 */
function extractUserNameFromSelection(selection) {
    // Check for email format: "Name <email>"
    const startOfEmail = selection.indexOf('<');
    if (startOfEmail > 0) {
        return selection.substring(0, startOfEmail - 1);
    }

    // Check for GitHub format: "Name (@github)"
    const startOfGitHub = selection.indexOf('(@');
    if (startOfGitHub > 0) {
        return selection.substring(0, startOfGitHub - 1);
    }

    // Just a name
    return selection;
}

/**
 * Formats a single developer for display in QuickPick
 * @param {Object} dev - Developer object
 * @returns {string} Formatted string
 */
function formatSingleDeveloper(dev) {
    if (!dev) return 'Unknown Developer';
    if (dev.websiteUrl) return `${dev.userName} (${dev.websiteUrl})`;
    if (dev.platformUsername) return `${dev.userName} (@${dev.platformUsername})`;
    if (dev.email) return `${dev.userName} <${dev.email}>`;
    return dev.userName;
}

/**
 * Formats developer array into display string
 * @param {Array} developers - Array of developer objects
 * @returns {string} Formatted string
 */
function formatDeveloperList(developers) {
    return developers.filter(dev => dev).map(dev => {
        if (dev.websiteUrl) return `${dev.userName} (${dev.websiteUrl})`;
        if (dev.platformUsername) return `${dev.userName} (@${dev.platformUsername})`;
        if (dev.email) return `${dev.userName} <${dev.email}>`;
        return dev.userName;
    }).join(', ');
}

/**
 * Prompts user about how to use Storyteller
 */
function promptAboutStoryteller(requiresOpenFolder) {
    let message = MESSAGES.HOW_TO_START;
    
    if (requiresOpenFolder) {
        message = MESSAGES.OPEN_FOLDER_REQUIRED + ' ' + message;
    }
    
    vscode.window.showInformationMessage(message);
}

module.exports = {
    registerCommands,
    createFirstDeveloper,
    getCurrentSelectionEvents
};