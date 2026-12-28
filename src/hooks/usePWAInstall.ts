import {useCallback, useEffect, useRef, useState} from 'react';
import {registerSW} from 'virtual:pwa-register';
import {
  PINNED_CACHE_NAME,
  buildAppReloadUrl,
  compareAppAssetsManifests,
  extractAppShellAssetUrls,
  getCanonicalAppAssetsUrl,
  getCanonicalIndexUrl,
  isInstalledAppWindow,
  resolveManifestAssetUrls,
  type UpdateCheckStatus,
  type UpdateDownloadProgress,
} from '../utils/pwaUpdateUtils';
import {
  cleanupStagedCache,
  commitStagedUpdate,
  fetchServerAppAssetsManifest,
  readPinnedAppAssetsManifest,
  stagePinnedUpdate,
} from '../utils/pwaStaging';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'; platform: string}>;
}

function postMessageWithReply<T>(
  worker: ServiceWorker,
  message: Record<string, unknown>,
  timeoutMs = 15_000,
): Promise<T | null> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      resolve(null);
    }, timeoutMs);

    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve((event.data as T) ?? null);
    };

    try {
      worker.postMessage(message, [channel.port2]);
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

function getAppScopeUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  return new URL(base, window.location.origin).href;
}

async function ensurePinnedCacheFromClient(): Promise<void> {
  if (typeof caches === 'undefined') return;
  const hasPinned = await caches.has(PINNED_CACHE_NAME);
  if (hasPinned) {
    const existing = await caches.open(PINNED_CACHE_NAME);
    const keys = await existing.keys();
    if (keys.length > 0) return;
  }

  const scope = getAppScopeUrl();
  const indexUrl = getCanonicalIndexUrl(scope);
  const manifestUrl = getCanonicalAppAssetsUrl(scope);
  const res = await fetch(indexUrl, {cache: 'no-store', credentials: 'same-origin'}).catch(
    () => fetch(scope, {cache: 'no-store', credentials: 'same-origin'}),
  );
  if (!res.ok) return;

  const cache = await caches.open(PINNED_CACHE_NAME);
  await cache.put(indexUrl, res.clone());
  await cache.put(scope, res.clone());

  let manifestUrls: string[] = [];
  try {
    const manifestPayload = await fetchServerAppAssetsManifest(scope);
    if (manifestPayload) {
      manifestUrls = resolveManifestAssetUrls(manifestPayload.manifest, scope);
      await cache.put(
        manifestUrl,
        new Response(manifestPayload.rawText, {
          status: manifestPayload.status,
          statusText: manifestPayload.statusText,
          headers: {'Content-Type': 'application/json; charset=utf-8'},
        }),
      );
    }
  } catch {
    // Ignore if manifest is unavailable during fallback snapshot
  }

  const html = await res.clone().text();
  const assetUrls = Array.from(
    new Set([...manifestUrls, ...extractAppShellAssetUrls(html, scope)]),
  );

  for (const url of assetUrls) {
    if (url === indexUrl || url === scope || url === manifestUrl) continue;
    try {
      const assetRes = await fetch(url, {credentials: 'same-origin'});
      if (assetRes.ok) {
        await cache.put(url, assetRes);
      }
    } catch {
      // Ignore individual asset failure during fallback snapshot
    }
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isAppMode, setIsAppMode] = useState(() => isInstalledAppWindow());
  const [isIOS, setIsIOS] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [updateStatus, setUpdateStatus] = useState<UpdateCheckStatus>('idle');
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] =
    useState<UpdateDownloadProgress | null>(null);
  const [hasWaitingUpdate, setHasWaitingUpdate] = useState(false);

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const hasTriggeredReloadRef = useRef(false);

  const performAppReload = useCallback(() => {
    if (hasTriggeredReloadRef.current) return;
    hasTriggeredReloadRef.current = true;
    const ensureApp = isInstalledAppWindow();
    const targetUrl = buildAppReloadUrl(window.location.href, ensureApp);
    try {
      const parsed = new URL(targetUrl);
      const cleanUrl = ensureApp
        ? `${parsed.origin}${parsed.pathname}?app=1`
        : targetUrl;
      if (
        cleanUrl === window.location.href &&
        !window.location.hash
      ) {
        window.location.replace(cleanUrl);
        return;
      }
      window.location.replace(cleanUrl);
    } catch {
      window.location.reload();
    }
  }, []);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as {standalone?: boolean}).standalone ===
        true;
    setIsInstalled(isStandalone);
    setIsAppMode(isInstalledAppWindow());

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    // Clean up any leftover abandoned staging cache from an interrupted session
    void cleanupStagedCache();

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setIsAppMode(true);
      setDeferredPrompt(null);
    };

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const watchRegistrationUpdates = (registration: ServiceWorkerRegistration) => {
      registrationRef.current = registration;
      if (registration.waiting) {
        setHasWaitingUpdate(true);
      }
      const onUpdateFound = () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (
            installing.state === 'installed' &&
            Boolean(registration.active)
          ) {
            setHasWaitingUpdate(true);
          }
        });
      };
      registration.addEventListener('updatefound', onUpdateFound);
      return () =>
        registration.removeEventListener('updatefound', onUpdateFound);
    };

    let cleanupUpdateWatcher: (() => void) | undefined;

    // Register custom Service Worker in prompt mode — NEVER auto-reload
    registerSW({
      immediate: true,
      onOfflineReady() {
        setOfflineReady(true);
      },
      onNeedRefresh() {
        setHasWaitingUpdate(true);
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        if (!cleanupUpdateWatcher) {
          cleanupUpdateWatcher = watchRegistrationUpdates(registration);
        } else {
          registrationRef.current = registration;
          if (registration.waiting) setHasWaitingUpdate(true);
        }
        if (registration.active) {
          setOfflineReady(true);
          if (isInstalledAppWindow()) {
            void postMessageWithReply(registration.active, {
              type: 'SNAPSHOT_PINNED_IF_MISSING',
            });
          }
        }
      },
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((registration) => {
          if (!cleanupUpdateWatcher) {
            cleanupUpdateWatcher = watchRegistrationUpdates(registration);
          } else {
            registrationRef.current = registration;
            if (registration.waiting) setHasWaitingUpdate(true);
          }
          setOfflineReady(true);
          if (isInstalledAppWindow()) {
            const active = registration.active;
            if (active) {
              return postMessageWithReply(active, {
                type: 'SNAPSHOT_PINNED_IF_MISSING',
              }).then((reply) => {
                if (!reply) {
                  return ensurePinnedCacheFromClient();
                }
              });
            }
            return ensurePinnedCacheFromClient();
          }
          return undefined;
        })
        .catch(() => {});

      return () => {
        cleanupUpdateWatcher?.();
        window.removeEventListener(
          'beforeinstallprompt',
          handleBeforeInstallPrompt,
        );
        window.removeEventListener('appinstalled', handleAppInstalled);
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      };
    }

    return () => {
      cleanupUpdateWatcher?.();
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt,
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const triggerInstall = async (): Promise<'accepted' | 'dismissed' | 'fallback'> => {
    if (!deferredPrompt) {
      return 'fallback';
    }
    await deferredPrompt.prompt();
    const {outcome} = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
    }
    return outcome;
  };

  const checkForUpdate = useCallback(async () => {
    if (
      updateStatus === 'checking' ||
      updateStatus === 'downloading' ||
      updateStatus === 'ready-to-reload' ||
      updateStatus === 'applying'
    ) {
      return;
    }
    setUpdateStatus('checking');
    setUpdateMessage(null);
    setDownloadProgress(null);

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setUpdateStatus('offline');
      setUpdateMessage(
        'You are offline — running on your saved local version.',
      );
      return;
    }

    try {
      // Gently check for a newer SW registration in the background (never activates it)
      const registration =
        registrationRef.current ??
        ('serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration().catch(() => undefined)
          : undefined);
      if (registration) {
        registrationRef.current = registration;
        void registration.update().catch(() => {});
      }

      const scope = getAppScopeUrl();
      // Strictly fetch ./app-assets.json from 'self' with cache: 'no-store'
      const serverPayload = await fetchServerAppAssetsManifest(scope);
      if (!serverPayload) {
        setUpdateStatus('offline');
        setUpdateMessage(
          'You are offline — running on your saved local version.',
        );
        return;
      }

      // Compare buildId against app-assets.json inside pinned-app-cache
      // (missing manifest in an older pinned build seamlessly triggers update-available)
      const pinnedManifest = await readPinnedAppAssetsManifest(scope);
      const comparison = compareAppAssetsManifests(
        pinnedManifest,
        serverPayload.manifest,
      );

      if (comparison === 'up-to-date') {
        setHasWaitingUpdate(false);
        setUpdateStatus('up-to-date');
        setUpdateMessage('You are already on the latest version.');
        return;
      }

      setUpdateStatus('update-available');
      setUpdateMessage(null);
    } catch {
      setUpdateStatus('offline');
      setUpdateMessage(
        'You are offline — running on your saved local version.',
      );
    }
  }, [updateStatus]);

  const ignoreUpdate = useCallback(() => {
    if (
      updateStatus === 'downloading' ||
      updateStatus === 'ready-to-reload' ||
      updateStatus === 'applying'
    ) {
      return;
    }
    setDownloadProgress(null);
    setUpdateStatus('idle');
    setUpdateMessage(null);
    if (updateStatus === 'download-error') {
      void cleanupStagedCache();
    }
  }, [updateStatus]);

  const cancelDownload = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    void cleanupStagedCache();
    setDownloadProgress(null);
    setUpdateStatus('idle');
    setUpdateMessage(null);
  }, []);

  const dismissUpdateNotice = useCallback(() => {
    if (
      updateStatus === 'offline' ||
      updateStatus === 'up-to-date' ||
      updateStatus === 'error'
    ) {
      setUpdateStatus('idle');
      setUpdateMessage(null);
    }
  }, [updateStatus]);

  /**
   * Step 2: Downloads all new app-shell files into pinned-app-cache-staging
   * with real streamed progress. Does NOT touch pinned-app-cache or reload.
   */
  const applyUpdate = useCallback(async () => {
    if (updateStatus === 'downloading' || updateStatus === 'applying') return;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setUpdateStatus('downloading');
    setUpdateMessage(null);
    setDownloadProgress({
      completedFiles: 0,
      totalFiles: 1,
      currentFile: 'app-assets.json',
      receivedBytes: 0,
      totalBytes: null,
      percent: 0,
      mode: 'files',
    });

    try {
      await stagePinnedUpdate({
        scopeUrl: getAppScopeUrl(),
        signal: controller.signal,
        onProgress: (progress) => {
          if (!controller.signal.aborted) {
            setDownloadProgress(progress);
          }
        },
      });

      if (controller.signal.aborted) {
        await cleanupStagedCache();
        return;
      }

      abortControllerRef.current = null;
      setUpdateStatus('ready-to-reload');
      setUpdateMessage(null);
    } catch (err) {
      abortControllerRef.current = null;
      const isAbort =
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError');
      if (isAbort) {
        await cleanupStagedCache();
        setDownloadProgress(null);
        setUpdateStatus('idle');
        setUpdateMessage(null);
        return;
      }
      setUpdateStatus('download-error');
      setUpdateMessage(
        err instanceof Error
          ? err.message
          : 'Could not download the update. Your current installed version was kept.',
      );
    }
  }, [updateStatus]);

  /**
   * Step 3: Strictly awaited single-pass swap before reloading:
   * 1) Flush pending note autosave
   * 2) Verify every staged entry (incl. index.html + app-assets.json)
   * 3) Clear old pinned-app-cache, copy every entry with canonical keys, delete staging
   * 4) If a waiting Service Worker exists, skipWaiting & await activation (with timeout)
   * 5) Reload cleanly ONCE preserving ?app=1 (no controllerchange race)
   */
  const confirmReloadNow = useCallback(
    async (onBeforeReload?: () => Promise<void> | void) => {
      if (updateStatus === 'applying') return;
      setUpdateStatus('applying');
      setUpdateMessage(null);

      try {
        // 1. Flush pending note autosave
        if (onBeforeReload) {
          await onBeforeReload();
        }

        // 2 & 3 & 4. Verify staging, clear+copy pinned-app-cache, delete staging
        await commitStagedUpdate(getAppScopeUrl());

        // 5. Activate waiting SW cleanly without controllerchange double-reload race
        const registration =
          registrationRef.current ??
          ('serviceWorker' in navigator
            ? await navigator.serviceWorker
                .getRegistration()
                .catch(() => undefined)
            : undefined);
        const waitingWorker = registration?.waiting ?? null;

        if (waitingWorker) {
          const activatedPromise = new Promise<void>((resolve) => {
            let settled = false;
            const finish = () => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              waitingWorker.removeEventListener('statechange', onStateChange);
              resolve();
            };
            const onStateChange = () => {
              if (
                waitingWorker.state === 'activated' ||
                waitingWorker.state === 'redundant'
              ) {
                finish();
              }
            };
            const timer = setTimeout(finish, 2500);
            waitingWorker.addEventListener('statechange', onStateChange);
            if (
              waitingWorker.state === 'activated' ||
              waitingWorker.state === 'redundant'
            ) {
              finish();
            }
          });

          await postMessageWithReply(
            waitingWorker,
            {type: 'SKIP_WAITING'},
            2500,
          );
          if (
            waitingWorker.state !== 'activated' &&
            waitingWorker.state !== 'redundant'
          ) {
            await activatedPromise;
          }
        }

        setHasWaitingUpdate(false);

        // 6. Single clean reload preserving ?app=1
        performAppReload();
      } catch (err) {
        hasTriggeredReloadRef.current = false;
        setUpdateStatus('download-error');
        setUpdateMessage(
          err instanceof Error
            ? err.message
            : 'Could not apply the update. Your current installed version was kept.',
        );
      }
    },
    [performAppReload, updateStatus],
  );

  return {
    canPromptInstall: !!deferredPrompt,
    isInstalled,
    isAppMode,
    isIOS,
    offlineReady,
    isOnline,
    updateStatus,
    updateMessage,
    downloadProgress,
    hasWaitingUpdate,
    triggerInstall,
    checkForUpdate,
    applyUpdate,
    cancelDownload,
    confirmReloadNow,
    ignoreUpdate,
    dismissUpdateNotice,
  };
}
