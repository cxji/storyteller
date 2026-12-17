const vscode = require('vscode');
const path = require('path');
const fs = require('fs');

const { STORYTELLER_DIR, STATUS_BAR, STARTUP_DELAY_MS, CONFIG_NAMESPACE, CONFIG_OPENAI_API_KEY, IGNORE_FILE_DEBOUNCE_MS, PROJECT_FOLDER_PATTERN } = require('./src/constants');
const { registerCommands } = require('./src/commands');
const { initializeFileWatcher } = require('./src/file-watcher');
const { initializeClipboard, disposeClipboard } = require('./src/clipboard');
const { updateStatusBar } = require('./src/status-bar');

const ProjectManager = require('./core/project/ProjectManager');
const Reconciler = require('./core/project/Reconciler');

/**
 * Shared state accessible by all modules.
 *
 * A window can hold several Storyteller projects, one per folder (for example
 * the 'project...' folders inside a shared devcontainer folder). Each file
 * belongs to at most one project: the one with the deepest folder containing
 * it. Files outside every project are not tracked.
 *
 * projects: Map of project folder path -> { dir, name, projectManager, reconciler }
 *
 * projectManager, reconciler and isActive describe the 'current' project: the
 * one that owns the file being edited, or the last one that was used.
 */
const state = {
    extensionContext: null,
    projects: new Map(),
    lastProject: null,
    startingDirs: new Set(),
    ignoreFileWatcher: null,
    ignoreFileChangeNotified: false,
    ignoreFileDebounceTimer: null
};

/**
 * Returns the project that owns a file or folder path (the deepest project
 * folder containing it), or null if the path is not inside any project
 */
function getProjectForPath(fsPath) {
    if (!fsPath) return null;

    let owner = null;
    for (const project of state.projects.values()) {
        if (fsPath === project.dir || fsPath.startsWith(project.dir + path.sep)) {
            if (owner === null || project.dir.length > owner.dir.length) {
                owner = project;
            }
        }
    }
    return owner;
}

/**
 * Returns the project the user is working in: the owner of the file in the
 * active editor, otherwise the last project used, otherwise the only project
 */
function getCurrentProject() {
    const editor = vscode.window.activeTextEditor;
    if (editor && editor.document.uri.scheme === 'file') {
        const owner = getProjectForPath(editor.document.fileName);
        if (owner) {
            state.lastProject = owner;
            return owner;
        }
    }

    if (state.lastProject && state.projects.has(state.lastProject.dir)) {
        return state.lastProject;
    }
    if (state.projects.size === 1) {
        return state.projects.values().next().value;
    }
    return null;
}

/**
 * Makes sure there is a current project for a command to act on. If there are
 * several and none is current, the user chooses. Returns null if there is none.
 */
async function ensureProject() {
    const current = getCurrentProject();
    if (current) return current;

    if (state.projects.size === 0) {
        promptAboutStoryteller(true);
        return null;
    }

    const choices = Array.from(state.projects.values()).map(project => ({
        label: project.name,
        description: project.dir,
        project
    }));
    const picked = await vscode.window.showQuickPick(choices, {
        placeHolder: 'Which Storyteller project?'
    });
    if (!picked) return null;

    state.lastProject = picked.project;
    refreshStatusBar();
    return picked.project;
}

Object.defineProperties(state, {
    currentProject: { get: () => getCurrentProject() },
    projectManager: { get: () => { const p = getCurrentProject(); return p ? p.projectManager : null; } },
    reconciler: { get: () => { const p = getCurrentProject(); return p ? p.reconciler : null; } },
    isActive: { get: () => getCurrentProject() !== null }
});

state.getProjectForPath = getProjectForPath;
state.ensureProject = ensureProject;

/**
 * Only one playback is served at a time. Stops the playback server of every
 * other project and starts this project's. Resolves to the port it is on
 * (the first free one) or null if it could not start.
 */
state.activatePlaybackServer = async (project) => {
    for (const other of state.projects.values()) {
        if (other !== project) {
            other.projectManager.stopPlaybackServer();
        }
    }
    return project.projectManager.startPlaybackServer();
};

/**
 * @param {vscode.ExtensionContext} context
 */
function activate(context) {
    state.extensionContext = context;

    //register all commands
    registerCommands(context, state);

    //the status bar follows the file being edited
    context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(() => refreshStatusBar()));

    if (vscode.workspace.workspaceFolders) {
        //watch for changes and the clipboard for every project in the window,
        //this also notices new 'project...' folders
        state.autoStartProject = (dir) => startNewProject(dir, true);
        state.stopProject = stopProject;
        initializeFileWatcher(context, state);
        initializeClipboard(context, state);
        initializeIgnoreFileWatcher();

        updateStatusBar(STATUS_BAR.STARTING);
        //calling this in an async way to avoid blocking activation
        setTimeout(() => discoverProjects(), STARTUP_DELAY_MS);
    } else {
        //no workspace open
        updateStatusBar(STATUS_BAR.READY_TO_START);
        promptAboutStoryteller(true);
    }
}

/**
 * Returns the folders directly inside a folder that could hold a project
 */
function getChildFolders(parentDir) {
    try {
        return fs.readdirSync(parentDir, { withFileTypes: true })
            .filter(entry => entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules')
            .map(entry => path.join(parentDir, entry.name));
    } catch (err) {
        return [];
    }
}

/**
 * Finds the projects when the window opens: existing ones are resumed and
 * folders named 'project...' get a new one
 */
async function discoverProjects() {
    //holds the window open in a 'starting' state until every project is up
    const startupKey = '<startup>';
    state.startingDirs.add(startupKey);
    refreshStatusBar();

    try {
        for (const folder of vscode.workspace.workspaceFolders) {
            const root = folder.uri.fsPath;

            if (fs.existsSync(path.join(root, STORYTELLER_DIR))) {
                //the whole folder is a project
                await resumeExistingProject(root);
                continue;
            }

            for (const dir of getChildFolders(root)) {
                if (fs.existsSync(path.join(dir, STORYTELLER_DIR))) {
                    await resumeExistingProject(dir);
                } else if (PROJECT_FOLDER_PATTERN.test(path.basename(dir))) {
                    await startNewProject(dir, true);
                }
            }
        }
    } finally {
        state.startingDirs.delete(startupKey);
        refreshStatusBar();
    }

    if (state.projects.size === 0) {
        promptAboutStoryteller(false);
    } else {
        showCurrentState();
    }
}

/**
 * Watch for changes to st-ignore.json and notify user once per session (debounced)
 */
function initializeIgnoreFileWatcher() {
    const notifyDebounced = () => {
        //clear any existing timer
        if (state.ignoreFileDebounceTimer) {
            clearTimeout(state.ignoreFileDebounceTimer);
        }

        //start a new timer
        state.ignoreFileDebounceTimer = setTimeout(async () => {
            if (!state.ignoreFileChangeNotified) {
                state.ignoreFileChangeNotified = true;

                const selection = await vscode.window.showInformationMessage(
                    'st-ignore.json changed. Restart Storyteller to apply new ignore rules.',
                    'Remind Me Again If This File Changes',
                );

                if (selection === 'Remind Me Again If This File Changes') {
                    state.ignoreFileChangeNotified = false;
                }
            }
        }, IGNORE_FILE_DEBOUNCE_MS);
    };

    //an st-ignore.json can be in any project folder
    const watchers = vscode.workspace.workspaceFolders.map(folder => {
        const watcher = vscode.workspace.createFileSystemWatcher(
            new vscode.RelativePattern(folder, '**/st-ignore.json'),
            false, // don't ignore creates
            false, // don't ignore changes
            false  // don't ignore deletes
        );
        state.extensionContext.subscriptions.push(watcher.onDidCreate(notifyDebounced));
        state.extensionContext.subscriptions.push(watcher.onDidChange(notifyDebounced));
        state.extensionContext.subscriptions.push(watcher.onDidDelete(notifyDebounced));
        state.extensionContext.subscriptions.push(watcher);
        return watcher;
    });

    state.ignoreFileWatcher = watchers;
}

/**
 * Adds a started project to the window
 */
function registerProject(dir, projectManager, reconciler) {
    const project = {
        dir,
        name: path.basename(dir),
        projectManager,
        reconciler
    };
    state.projects.set(dir, project);
    state.lastProject = project;
    return project;
}

/**
 * Creates a project manager for a folder
 */
function createProjectManager(dir) {
    const config = vscode.workspace.getConfiguration(CONFIG_NAMESPACE);
    const openaiApiKey = config.get(CONFIG_OPENAI_API_KEY);
    const extensionVersion = state.extensionContext.extension.packageJSON.version;

    //an st-ignore.json in the workspace folder holding this project is shared by all of its projects
    const workspaceFolder = (vscode.workspace.workspaceFolders || []).find(folder => dir.startsWith(folder.uri.fsPath + path.sep));
    const sharedIgnoreDirPath = workspaceFolder ? workspaceFolder.uri.fsPath : null;

    return new ProjectManager(dir, STORYTELLER_DIR, extensionVersion, openaiApiKey, sharedIgnoreDirPath);
}

/**
 * Resume an existing Storyteller project in a folder
 */
async function resumeExistingProject(dir) {
    if (state.projects.has(dir)) return;

    try {
        const projectManager = createProjectManager(dir);
        await projectManager.startStoryteller(false);

        //check for discrepancies
        const reconciler = new Reconciler(projectManager);

        if (reconciler.areDiscrepanciesPresent()) {
            const { resolveDiscrepancies } = require('./src/reconciler-ui');

            vscode.window.showInformationMessage(
                `There were some changes to ${path.basename(dir)} when Storyteller wasn't active. ` +
                "In a moment you will be prompted to resolve the discrepancies."
            );

            const action = await resolveDiscrepancies(reconciler, projectManager);

            if (action === 'stop') {
                projectManager.stopStoryteller();
                return;
            }
        }

        registerProject(dir, projectManager, reconciler);
        refreshStatusBar();
    } catch (err) {
        console.error("Error resuming project:", err);
        vscode.window.showErrorMessage(`Storyteller couldn't resume the project in ${path.basename(dir)}. ${err.message}`);
    }
}

/**
 * Start tracking a new project in a folder
 * @param {string} dir - The project folder
 * @param {boolean} isAutomatic - True when started because of the folder's name
 */
async function startNewProject(dir, isAutomatic = false) {
    //already tracked (or being set up)
    if (state.projects.has(dir) || state.startingDirs.has(dir)) return;

    state.startingDirs.add(dir);
    refreshStatusBar();

    let projectManager = null;
    try {
        projectManager = createProjectManager(dir);
        await projectManager.startStoryteller(true);

        //check for existing files to add
        const reconciler = new Reconciler(projectManager);

        if (reconciler.areDiscrepanciesPresent()) {
            await reconciler.addExistingFilesDirs();
        }

        //from here on the project's changes are tracked
        registerProject(dir, projectManager, reconciler);

        //prompt for developer info (only asked once, then remembered)
        const { createFirstDeveloper } = require('./src/commands');
        await createFirstDeveloper(projectManager, state.extensionContext);

        if (isAutomatic) {
            vscode.window.setStatusBarMessage(`Storyteller is tracking ${path.basename(dir)}`, 5000);
        }
    } catch (err) {
        console.error("Error starting new project:", err);
        vscode.window.showErrorMessage(`Storyteller couldn't start tracking ${path.basename(dir)}. ${err.message}`);
        if (state.projects.has(dir)) {
            state.projects.delete(dir);
        }
        if (projectManager) {
            try { projectManager.stopStoryteller(); } catch (e) { /* not started */ }
        }
    } finally {
        state.startingDirs.delete(dir);
        refreshStatusBar();
    }
}

/**
 * Stop tracking a project (its files and recording stay on disk)
 */
function stopProject(project) {
    if (!project || !state.projects.has(project.dir)) return;

    try {
        project.projectManager.stopStoryteller();
    } catch (err) {
        console.error('Error stopping project:', err);
    }

    state.projects.delete(project.dir);
    if (state.lastProject === project) {
        state.lastProject = null;
    }

    refreshStatusBar();
    vscode.window.setStatusBarMessage(`Storyteller stopped tracking ${project.name}`, 5000);
}

/**
 * Lists the folders that could be started as a project: the folders directly
 * inside each workspace folder that are not tracked yet and, if nothing is
 * tracked, the workspace folder itself
 */
function listUntrackedFolders() {
    const folders = [];

    for (const workspaceFolder of vscode.workspace.workspaceFolders || []) {
        const root = workspaceFolder.uri.fsPath;

        for (const dir of getChildFolders(root)) {
            if (!state.projects.has(dir) && !state.startingDirs.has(dir)) {
                folders.push({ dir, label: path.basename(dir), isRoot: false });
            }
        }

        if (state.projects.size === 0 && !state.projects.has(root)) {
            folders.push({ dir: root, label: path.basename(root), isRoot: true });
        }
    }
    return folders;
}

/**
 * Updates the status bar for the file being edited. A file outside every
 * project shows a warning because its changes are not being recorded.
 */
function refreshStatusBar() {
    if (state.startingDirs.size > 0) {
        updateStatusBar(STATUS_BAR.STARTING);
        return;
    }
    if (state.projects.size === 0) {
        updateStatusBar(STATUS_BAR.READY_TO_START);
        return;
    }

    const editor = vscode.window.activeTextEditor;
    const filePath = editor && editor.document.uri.scheme === 'file' ? editor.document.fileName : null;
    const owner = getProjectForPath(filePath);

    if (owner) {
        updateStatusBar(withProjectName(STATUS_BAR.ACTIVE, owner));
        return;
    }

    //a file in the window that no project covers
    const isInWorkspace = filePath && (vscode.workspace.workspaceFolders || []).some(folder => {
        return filePath.startsWith(folder.uri.fsPath + path.sep);
    });
    if (isInWorkspace && !filePath.split(path.sep).includes(STORYTELLER_DIR)) {
        updateStatusBar(STATUS_BAR.UNTRACKED);
        return;
    }

    //nothing specific is open so show the project that was last used
    const current = getCurrentProject();
    updateStatusBar(current ? withProjectName(STATUS_BAR.ACTIVE, current) : STATUS_BAR.READY_TO_START);
}

/**
 * Adds a project's name to a status bar configuration
 */
function withProjectName(config, project) {
    return {
        ...config,
        text: `${config.text} (${project.name})`,
        tooltip: `${config.tooltip} - project: ${project.name}`
    };
}

/**
 * Show current Storyteller state
 */
function showCurrentState() {
    if (state.projects.size === 0) {
        promptAboutStoryteller(true);
        return;
    }

    try {
        const lines = Array.from(state.projects.values()).map(project => {
            const activeDevs = project.projectManager.getActiveDevelopers();
            const devStrings = activeDevs.map(dev => {
                if (dev.platformUsername) return `${dev.userName} (@${dev.platformUsername})`;
                if (dev.email) return `${dev.userName} <${dev.email}>`;
                return dev.userName;
            });
            return `${project.name} [${devStrings.join(', ')}]`;
        });

        vscode.window.showInformationMessage(
            `Storyteller is tracking: ${lines.join('; ')}`
        );
    } catch (err) {
        console.error('Error in showCurrentState:', err);
    }
}

/**
 * Prompt user about how to use Storyteller
 */
function promptAboutStoryteller(requiresOpenFolder) {
    let message = "Folders named 'project...' are tracked automatically. To track another folder select " +
                  "'Storyteller: Start Tracking This Folder' from the command palette or click the " +
                  "'Start Storyteller' button below.";

    if (requiresOpenFolder) {
        message = 'You must open a folder to use Storyteller. ' + message;
    }

    vscode.window.showInformationMessage(message);
}

/**
 * Called when the extension is deactivated
 */
function deactivate() {
    for (const project of Array.from(state.projects.values())) {
        try {
            project.projectManager.stopStoryteller();
        } catch (err) {
            console.error('Error stopping project:', err);
        }
    }
    state.projects.clear();
    state.lastProject = null;

    //clean up clipboard overrides
    disposeClipboard();

    if (state.ignoreFileDebounceTimer) {
        clearTimeout(state.ignoreFileDebounceTimer);
        state.ignoreFileDebounceTimer = null;
    }

    updateStatusBar(STATUS_BAR.READY_TO_START);
}

module.exports = {
    activate,
    deactivate,
    //exported for use by command handlers
    state,
    startNewProject,
    stopProject,
    listUntrackedFolders,
    refreshStatusBar,
    showCurrentState,
    promptAboutStoryteller
};
