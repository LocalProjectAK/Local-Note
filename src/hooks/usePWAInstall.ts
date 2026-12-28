import {useCallback, useEffect, useRef, useState} from 'react';
import {registerSW} from 'virtual:pwa-register';
import {
  PINNED_CACHE_NAME,
  UPDATE_FETCH_HEADER,
  areSnapshotsIdentical,
  buildAppReloadUrl,
  extractAppShellAssetUrls,
  getCanonicalIndexUrl,
  isInstalledAppWindow,
  normalizeSameOriginUrls,
  type UpdateCheckStatus,
  type UpdateDownloadProgress,
} from '../utils/pwaUpdateUtils';
import {
  cleanupStagedCache,
  commitStagedUpdate,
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
  const res = await fetch(indexUrl, {cache: 'no-store', credentials: 'same-origin'}).catch(
    () => fetch(scope, {cache: 'no-store', credentials: 'same-origin'}),
  );
  if (!res.ok) return;

  const html = await res.clone().text();
  const assetUrls = extractAppShellAssetUrls(html, scope);
  const cache = await caches.open(PINNED_CACHE_NAME);
  await cache.put(indexUrl, res.clone());
  await cache.put(scope, res.clone());

  for (const url of assetUrls) {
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
  const pendingServerUrlsRef = useRef<string[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);
  const approvedReloadRef = useRef(false);
  const hasTriggeredReloadRef = useRef(false);

  const performAppReload = useCallback(() => {
    const ensureApp = isInstalledAppWindow();
    const targetUrl = buildAppReloadUrl(window.location.href, ensureApp);
    if (targetUrl !== window.location.href) {
      window.location.replace(targetUrl);
    } else {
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
      const handleControllerChange = () => {
        if (approvedReloadRef.current && !hasTriggeredReloadRef.current) {
          hasTriggeredReloadRef.current = true;
          approvedReloadRef.current = false;
          performAppReload();
        }
      };
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        handleControllerChange,
      );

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
        navigator.serviceWorker.removeEventListener(
          'controllerchange',
          handleControllerChange,
        );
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
  }, [performAppReload]);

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
    pendingServerUrlsRef.current = [];

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setUpdateStatus('offline');
      setUpdateMessage(
        'You are offline — running on your saved local version.',
      );
      return;
    }

    try {
      // Refresh SW registration check gently (does NOT activate waiting SW)
      const registration =
        registrationRef.current ??
        ('serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration().catch(() => undefined)
          : undefined);
      if (registration) {
        registrationRef.current = registration;
        await registration.update().catch(() => {});
      }

      const activeWorker =
        registration?.active ??
        ('serviceWorker' in navigator
          ? navigator.serviceWorker.controller
          : null);

      let result: {
        status: 'offline' | 'up-to-date' | 'update-available';
        serverUrls?: string[];
      } | null = null;

      if (activeWorker) {
        result = await postMessageWithReply(activeWorker, {
          type: 'CHECK_PINNED_UPDATE',
        });
      }

      // Client fallback if SW message didn't reply
      if (!result) {
        const scope = getAppScopeUrl();
        const indexUrl = getCanonicalIndexUrl(scope);
        let serverRes: Response;
        try {
          serverRes = await fetch(indexUrl, {
            cache: 'no-store',
            credentials: 'same-origin',
            headers: {[UPDATE_FETCH_HEADER]: '1'},
          });
          if (!serverRes.ok) {
            serverRes = await fetch(scope, {
              cache: 'no-store',
              credentials: 'same-origin',
              headers: {[UPDATE_FETCH_HEADER]: '1'},
            });
          }
          if (!serverRes.ok) {
            result = {status: 'offline'};
          } else {
            const serverHtml = await serverRes.text();
            const serverAssets = extractAppShellAssetUrls(serverHtml, scope);
            const hasPinned =
              typeof caches !== 'undefined' &&
              (await caches.has(PINNED_CACHE_NAME));
            if (!hasPinned) {
              result = {
                status: 'update-available',
                serverUrls: normalizeSameOriginUrls(
                  [indexUrl, scope, ...serverAssets],
                  scope,
                ),
              };
            } else {
              const pinnedCache = await caches.open(PINNED_CACHE_NAME);
              const pinnedRes =
                (await pinnedCache.match(indexUrl, {ignoreSearch: true})) ??
                (await pinnedCache.match(scope, {ignoreSearch: true}));
              if (!pinnedRes) {
                result = {
                  status: 'update-available',
                  serverUrls: normalizeSameOriginUrls(
                    [indexUrl, scope, ...serverAssets],
                    scope,
                  ),
                };
              } else {
                const pinnedHtml = await pinnedRes.text();
                const pinnedAssets = extractAppShellAssetUrls(
                  pinnedHtml,
                  scope,
                );
                result = areSnapshotsIdentical(
                  pinnedHtml,
                  serverHtml,
                  pinnedAssets,
                  serverAssets,
                )
                  ? {status: 'up-to-date'}
                  : {
                      status: 'update-available',
                      serverUrls: normalizeSameOriginUrls(
                        [indexUrl, scope, ...serverAssets],
                        scope,
                      ),
                    };
              }
            }
          }
        } catch {
          result = {status: 'offline'};
        }
      }

      if (result.status === 'offline') {
        setUpdateStatus('offline');
        setUpdateMessage(
          'You are offline — running on your saved local version.',
        );
        return;
      }

      // If a newer SW is already waiting to activate, treat as update available too
      const hasWaitingWorker = Boolean(registration?.waiting);
      if (hasWaitingWorker) {
        setHasWaitingUpdate(true);
      }
      if (result.status === 'up-to-date' && !hasWaitingWorker) {
        setHasWaitingUpdate(false);
        setUpdateStatus('up-to-date');
        setUpdateMessage('You are already on the latest version.');
        return;
      }

      pendingServerUrlsRef.current = result.serverUrls ?? [];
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
    pendingServerUrlsRef.current = [];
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
      currentFile: 'index.html',
      receivedBytes: 0,
      totalBytes: null,
      percent: 0,
      mode: 'files',
    });

    try {
      const registration =
        registrationRef.current ??
        ('serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration().catch(() => undefined)
          : undefined);
      const waitingWorker = registration?.waiting ?? null;

      let extraUrls = [...pendingServerUrlsRef.current];
      if (waitingWorker) {
        const waitingManifest = await postMessageWithReply<{urls?: string[]}>(
          waitingWorker,
          {type: 'GET_PRECACHE_URLS'},
          5000,
        );
        if (waitingManifest?.urls?.length) {
          extraUrls = Array.from(
            new Set([...extraUrls, ...waitingManifest.urls]),
          );
        }
      }

      if (controller.signal.aborted) {
        await cleanupStagedCache();
        return;
      }

      await stagePinnedUpdate({
        scopeUrl: getAppScopeUrl(),
        extraUrls,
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
   * Step 3: Flushes pending note autosaves, swaps pinned-app-cache-staging
   * atomically into pinned-app-cache, deletes staging cache, activates any
   * waiting Service Worker, and reloads once preserving ?app=1.
   */
  const confirmReloadNow = useCallback(
    async (onBeforeReload?: () => Promise<void> | void) => {
      if (updateStatus === 'applying') return;
      setUpdateStatus('applying');
      setUpdateMessage(null);

      try {
        if (onBeforeReload) {
          await onBeforeReload();
        }

        await commitStagedUpdate();

        const registration =
          registrationRef.current ??
          ('serviceWorker' in navigator
            ? await navigator.serviceWorker
                .getRegistration()
                .catch(() => undefined)
            : undefined);
        const waitingWorker = registration?.waiting ?? null;

        hasTriggeredReloadRef.current = false;
        approvedReloadRef.current = true;
        setHasWaitingUpdate(false);

        if (waitingWorker) {
          await postMessageWithReply(
            waitingWorker,
            {type: 'SKIP_WAITING'},
            4000,
          );
          setTimeout(() => {
            if (approvedReloadRef.current && !hasTriggeredReloadRef.current) {
              hasTriggeredReloadRef.current = true;
              approvedReloadRef.current = false;
              performAppReload();
            }
          }, 600);
          return;
        }

        hasTriggeredReloadRef.current = true;
        approvedReloadRef.current = false;
        performAppReload();
      } catch (err) {
        approvedReloadRef.current = false;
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
