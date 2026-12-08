import * as vscode from 'vscode';
import * as fs from 'fs/promises';
import { OUTPUT_CHANNELS, CONFIG_SECTION } from './constants';
import { clampNumber } from './validation';
import { ExtensionConfig } from './types';

/**
 * Cache for output channels to prevent creating duplicates
 */
const outputChannelCache = new Map<string, vscode.OutputChannel>();

/**
 * Get or create an output channel
 * Reuses existing channels to prevent memory leaks
 */
export function getOrCreateOutputChannel(name: string): vscode.OutputChannel {
    if (!outputChannelCache.has(name)) {
        outputChannelCache.set(name, vscode.window.createOutputChannel(name));
    }
    return outputChannelCache.get(name)!;
}

/**
 * Dispose all cached output channels
 */
export function disposeAllOutputChannels(): void {
    for (const channel of outputChannelCache.values()) {
        channel.dispose();
    }
    outputChannelCache.clear();
}

/**
 * Format a file path for display by replacing home directory with ~
 */
export function formatPathForDisplay(filePath: string): string {
    const homeDir = process.env.HOME ?? process.env.USERPROFILE ?? '';
    if (homeDir && (filePath === homeDir || filePath.startsWith(homeDir + '/'))) {
        return filePath.replace(homeDir, '~');
    }
    return filePath;
}

/**
 * Expand a path by replacing ~ with the home directory.
 * Only expands a leading `~` or `~/` — `~user` forms are left untouched.
 */
export function expandPath(filePath: string): string {
    const homeDir = process.env.HOME ?? process.env.USERPROFILE ?? '';
    if (!homeDir) {
        return filePath;
    }
    if (filePath === '~') {
        return homeDir;
    }
    if (filePath.startsWith('~/')) {
        return homeDir + filePath.slice(1);
    }
    return filePath;
}

/**
 * Sleep for a specified duration
 */
export function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function clampConfigNumber(value: number, min: number, max: number, fallback: number): number {
    return clampNumber(value, min, max) ?? fallback;
}

/**
 * Get extension configuration with defaults
 */
export function getConfig(): ExtensionConfig {
    const config = vscode.workspace.getConfiguration(CONFIG_SECTION);

    return {
        defaultPort: clampConfigNumber(config.get('defaultPort', 3000), 1, 65535, 3000),
        // Preserve invalid overrides so startup can reject them rather than silently clamp.
        port: config.get<number | null>('port', null),
        host: config.get('host', ''),
        https: config.get('https', false),
        preferredPackageManager: config.get('preferredPackageManager', 'auto'),
        autoStartOnOpen: config.get('autoStartOnOpen', false),
        showNotifications: config.get('showNotifications', true),
        updateInterval: clampConfigNumber(config.get('updateInterval', 5000), 1000, 60000, 5000),
        devCommand: config.get('devCommand', 'dev'),
        projectDirectory: config.get('projectDirectory', ''),
        openBrowserOnStart: config.get('openBrowserOnStart', false),
        browserType: config.get<'external' | 'embedded'>('browserType', 'external') === 'embedded' ? 'embedded' : 'external',
        debug: config.get('debug', false),
        autoKillTimeout: clampConfigNumber(config.get('autoKillTimeout', 0), 0, Number.POSITIVE_INFINITY, 0),
        autoKillIdleTime: clampConfigNumber(config.get('autoKillIdleTime', 0), 0, Number.POSITIVE_INFINITY, 0),
        enableAutoCleanup: config.get('enableAutoCleanup', false),
        maxExtraServers: clampConfigNumber(config.get('maxExtraServers', 0), 0, Number.POSITIVE_INFINITY, 0),
        gracefulShutdownTimeout: clampConfigNumber(config.get('gracefulShutdownTimeout', 5000), 1000, 30000, 5000),
    };
}

/**
 * Open a server URL according to the configured browserType.
 * 'embedded' uses VS Code's built-in Simple Browser; anything else opens the
 * system browser. Both return the command/thenable so callers can await it.
 */
export function openServerUrl(url: string): Thenable<unknown> {
    const config = getConfig();
    if (config.browserType === 'embedded') {
        return vscode.commands.executeCommand('simpleBrowser.show', url);
    }
    return vscode.env.openExternal(vscode.Uri.parse(url));
}

/**
 * Open a server URL, forcing one destination regardless of the browserType
 * setting. Used by the explicit commands so both previews stay reachable.
 */
export function openServerUrlAs(url: string, embedded: boolean): Thenable<unknown> {
    if (embedded) {
        return vscode.commands.executeCommand('simpleBrowser.show', url);
    }
    return vscode.env.openExternal(vscode.Uri.parse(url));
}

/**
 * Debug logging utility
 */
export function debugLog(...args: unknown[]): void {
    const config = getConfig();
    if (config.debug) {
        const channel = getOrCreateOutputChannel(OUTPUT_CHANNELS.DEBUG);
        const timestamp = new Date().toISOString();
        channel.appendLine(`[${timestamp}] ${args.map(a => String(a)).join(' ')}`);
    }
}

/**
 * Show an error message with optional actions
 */
export function showError(message: string, ...actions: string[]): Thenable<string | undefined> {
    const config = getConfig();
    if (config.showNotifications) {
        return vscode.window.showErrorMessage(message, ...actions);
    }
    debugLog('Error:', message);
    return Promise.resolve(undefined);
}

/**
 * Show a warning message with optional actions
 */
export function showWarning(message: string, ...actions: string[]): Thenable<string | undefined> {
    const config = getConfig();
    if (config.showNotifications) {
        return vscode.window.showWarningMessage(message, ...actions);
    }
    debugLog('Warning:', message);
    return Promise.resolve(undefined);
}

/**
 * Show an info message with optional actions
 */
export function showInfo(message: string, ...actions: string[]): Thenable<string | undefined> {
    const config = getConfig();
    if (config.showNotifications) {
        return vscode.window.showInformationMessage(message, ...actions);
    }
    debugLog('Info:', message);
    return Promise.resolve(undefined);
}

/**
 * Handle errors with proper typing
 */
export function getErrorMessage(error: unknown): string {
    if (error instanceof Error) {
        return error.message;
    }
    if (typeof error === 'string') {
        return error;
    }
    return String(error);
}

/**
 * Check if a file exists (async)
 */
export async function fileExists(filePath: string): Promise<boolean> {
    try {
        await fs.access(filePath);
        return true;
    } catch {
        return false;
    }
}
