import React, { useState, useEffect, useCallback, useRef } from 'react';
import { NotificationsScreen } from './components/screens/NotificationsScreen';
import { NotificationBell } from './components/common/NotificationBell';
import { fetchNotifications, markThreadRead } from './services/notifications';
import {
  Heart,
  MessageSquare,
  User,
  CheckCircle2,
  ChevronLeft,
  ShieldAlert,
  Compass,
  Layers,
} from 'lucide-react';
import { SplashScreen } from './components/screens/SplashScreen';
import { SignUpScreen } from './components/screens/SignUpScreen';
import { AuthLayout } from './components/common/AuthLayout';
import { EmailVerificationScreen } from './components/screens/EmailVerificationScreen';
import { PasswordResetScreen } from './components/screens/PasswordResetScreen';
import { PhoneVerificationScreen } from './components/screens/PhoneVerificationScreen';
import { ProfessionSelectionScreen } from './components/screens/ProfessionSelectionScreen';
import { ServiceSelectionScreen } from './components/screens/ServiceSelectionScreen';
import { ProfileSetupScreen } from './components/screens/ProfileSetupScreen';
import { IdentityVerificationScreen } from './components/screens/IdentityVerificationScreen';
import { DiscoverScreen } from './components/screens/DiscoverScreen';
import { ExploreScreen } from './components/screens/ExploreScreen';
import { ProfileDetailScreen } from './components/screens/ProfileDetailScreen';
import { MatchCelebrationScreen } from './components/screens/MatchCelebrationScreen';
import { ChatScreen } from './components/screens/ChatScreen';
import { MatchesListScreen } from './components/screens/MatchesListScreen';
import { SettingsPrivacyScreen } from './components/screens/SettingsPrivacyScreen';
import { SubscriptionPlansScreen } from './components/screens/SubscriptionPlansScreen';
import { AppealScreen } from './components/screens/AppealScreen';
import { RealDatingOnboardingFlow } from './components/onboarding/RealDatingOnboardingFlow';
import { ReportCategoryKey } from './components/chat/BlockReportModal';
import { WassaaApi, type Pricing } from './services/api';
import { preloadImages, preparePhoto } from './services/media';
import {
  readSession,
  signOut,
  clearSession,
  isPasswordRecovery,
  getAuthRedirectResult,
  completePasswordRecovery,
  clearPasswordRecovery,
} from './services/supabase-auth';
import { clearStartupSnapshots, pruneStartupSnapshots, readStartupSnapshot, saveStartupSnapshot } from './services/cache';
import { getProfileCompletion } from './services/profile-readiness';
import { subscribeToMatch } from './services/realtime';
import { initAnalytics, identifyUser, resetAnalytics, track } from './services/analytics';
import { UserProfile, MatchItem, SubscriptionTier, ChatMessage, CreditPack } from './types';

type ScreenId =
  | 'splash'
  | 'signup'
  | 'email_verify'
  | 'password_reset'
  | 'phone_verify'
  | 'profession'
  | 'service'
  | 'profile_setup'
  | 'identity_verify'
  | 'onboarding_dating'
  | 'discover'
  | 'explore'
  | 'profile_view'
  | 'match_screen'
  | 'chat'
  | 'matches_list'
  | 'messages'
  | 'notifications'
  | 'settings_privacy'
  | 'settings'
  | 'subscription_plans'
  | 'appeal';

export default function App() {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [currentScreen, setCurrentScreen] = useState<ScreenId>('splash');

  // Discovery
  const [deck, setDeck] = useState<UserProfile[]>([]);
  const [deckIndex, setDeckIndex] = useState(0);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  // Explore keeps its own, wider page of people so browsing the grid never
  // reshuffles the deck the member was halfway through.
  const [exploreProfiles, setExploreProfiles] = useState<UserProfile[]>([]);
  const [exploreLoading, setExploreLoading] = useState(false);
  const [profileOrigin, setProfileOrigin] = useState<ScreenId>('discover');

  // Matches & chat
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [likesReceived, setLikesReceived] = useState<UserProfile[]>([]);
  const [activeMatchId, setActiveMatchId] = useState<string>('');
  const [activeMessages, setActiveMessages] = useState<ChatMessage[]>([]);
  const [notificationsUnread, setNotificationsUnread] = useState(0);
  // Where the bell was tapped from, so the notifications screen's back button
  // returns the member to the tab they were reading.
  const [notificationsOrigin, setNotificationsOrigin] = useState<ScreenId>('discover');
  // First-run teaching overlay on the deck: one gesture, shown once per member.
  const [showSwipeHint, setShowSwipeHint] = useState(false);
  const [activeChatPartner, setActiveChatPartner] = useState<UserProfile | null>(null);
  // Which list the conversation was opened from, so Back lands where the
  // member came from (the Messages tab, the Matches list, or discovery).
  const [chatOrigin, setChatOrigin] = useState<ScreenId>('messages');

  // Misc
  const [currentTier, setCurrentTier] = useState<SubscriptionTier>('free');
  const [credits, setCredits] = useState(0);
  const [packs, setPacks] = useState<CreditPack[]>([]);
  const [likesLocked, setLikesLocked] = useState(true);
  const [likesCost, setLikesCost] = useState(15);
  // Live credit prices from /billing/entitlements (matched 5/10, cold 10/15/20).
  const [pricing, setPricing] = useState<Pricing>({ text: 5, photo: 10, coldBase: 10, coldStep: 5, coldMax: 3, freeDailySwipes: 20, paidSwipe: 1, revealLikes: 15 });
  const [identityOrigin, setIdentityOrigin] = useState<ScreenId>('profile_setup');
  const [lastInteractedProfile, setLastInteractedProfile] = useState<UserProfile | null>(null);
  const [blockedUsers, setBlockedUsers] = useState<{ id: string; name: string; reason?: string; date?: string }[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  // Password auth has two surfaces: sign-up (email + confirm password, then a
  // verification link) and sign-in (email + password).
  const [emailAuthMode, setEmailAuthMode] = useState<'signup' | 'signin'>('signup');
  const [recoveryMode, setRecoveryMode] = useState(() => isPasswordRecovery());
  const [authRedirectError, setAuthRedirectError] = useState<string | null>(() => {
    const result = getAuthRedirectResult();
    return result.kind === 'error' ? (result.error || 'That link is invalid or has expired.') : null;
  });
  const [pendingMatch, setPendingMatch] = useState<{ id: string; partner: UserProfile } | null>(null);
  const lastMessageTs = useRef<string | undefined>(undefined);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }, []);

  /** Open the credit store (the retired "Plans" screen, now a pack store). */
  const openStore = useCallback(() => {
    track('store_opened');
    setCurrentScreen('subscription_plans');
  }, []);

  /**
   * Shared API error handler: CREDITS_NEEDED (402) means the action ran out of
   * credits — surface the reason and take the member to the store (KB §18E).
   */
  const handleApiError = useCallback((err: unknown, fallback: string) => {
    const e = err as Error & { code?: string };
    if (e.code === 'CREDITS_NEEDED') {
      showToast(e.message || 'You are out of credits.');
      setCurrentScreen('subscription_plans');
      return;
    }
    // A sanction applied while the app is open used to leave the member on a
    // screen whose every action failed with a toast. Move the account machine
    // to the state the server just reported.
    if (e.code === 'ACCOUNT_BANNED') {
      setCurrentUser((prev) => prev ? { ...prev, accountStatus: 'banned', restrictionReason: e.message } : prev);
      setCurrentScreen('appeal');
      showToast(e.message || 'This account has been banned.');
      return;
    }
    if (e.code === 'ACCOUNT_RESTRICTED') {
      setCurrentUser((prev) => prev ? { ...prev, accountStatus: 'restricted', restrictionReason: e.message } : prev);
      showToast(e.message || 'This account is restricted.');
      return;
    }
    // The server gate and the client readiness check can disagree after an
    // edit; the server is authoritative.
    if (e.code === 'ONBOARDING_REQUIRED') {
      setCurrentScreen('onboarding_dating');
      showToast(e.message || 'Complete your required profile setup.');
      return;
    }
    showToast(e.message || fallback);
  }, [showToast]);

  // Product analytics stays off until the member consents (Settings → Trust &
  // privacy); this only boots the SDK for members who already did.
  useEffect(() => { initAnalytics(); }, []);

  // ---------- Boot: paint from cache, then revalidate ----------
  useEffect(() => {
    let restoredAccountId = '';
    (async () => {
      // A password-recovery link (or an expired auth link) must open the reset
      // surface before any cached session paints the signed-in app.
      if (recoveryMode || authRedirectError) {
        setCurrentUser(null);
        setCurrentScreen('password_reset');
        setBooting(false);
        return;
      }

      // 1. Paint the last session before touching the network, so a returning
      //    member sees their deck instead of a blank shell on a slow connection.
      try {
        const session = readSession();
        // A magic-link redirect stores the session without a user id. Without an
        // id we cannot prove which account the snapshot belongs to, so we skip
        // the cache rather than risk painting a previous member's deck.
        const sessionAccountId = session?.user?.id || '';
        if (sessionAccountId) {
          const snapshot = readStartupSnapshot(sessionAccountId);
          if (snapshot?.user) {
            const cachedUser = snapshot.user.value;
            restoredAccountId = cachedUser.id;
            setCurrentUser(cachedUser);
            identifyUser(cachedUser);
            setCurrentTier(snapshot.entitlements?.value.tier ?? 'free');
            setCredits(snapshot.entitlements?.value.credits ?? cachedUser.credits ?? 0);
            if (snapshot.entitlements?.value.packs.length) setPacks(snapshot.entitlements.value.packs);
            if (snapshot.entitlements?.value.revealLikesCost) setLikesCost(snapshot.entitlements.value.revealLikesCost);
            if (snapshot.blocked) setBlockedUsers(snapshot.blocked.value);
            if (snapshot.matches) setMatches(snapshot.matches.value);
            if (snapshot.deck) setDeck(snapshot.deck.value);
            if (snapshot.explore) setExploreProfiles(snapshot.explore.value);
            const complete = getProfileCompletion(cachedUser).complete;
            setCurrentScreen(cachedUser.accountStatus === 'banned' ? 'appeal' : complete ? 'discover' : 'onboarding_dating');
            setBooting(false);
          }
        }
      } catch {
        // A corrupt cache must never stop the app from opening.
      }

      // 2. Revalidate against the server and apply anything that changed.
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      try {
        const user = await WassaaApi.fetchSession();
        if (!user) {
          // No session: sign out cleanly — unless we are merely offline, in which
          // case the cached view is the only thing the member can use.
          if (offline && restoredAccountId) {
            showToast('You are offline — showing your saved profiles.');
            return;
          }
          clearStartupSnapshots();
          if (restoredAccountId) {
            setCurrentUser(null);
            setCurrentScreen('splash');
          }
          return;
        }
        // The session belongs to a different account than the one we painted
        // from: drop the previous member's deck and matches before showing his.
        if (restoredAccountId && user.id !== restoredAccountId) {
          clearStartupSnapshots();
          setDeck([]);
          setMatches([]);
          setBlockedUsers([]);
          setExploreProfiles([]);
          setLikesReceived([]);
        }
        setCurrentUser(user);
        identifyUser(user);
        setCurrentTier('free');
        setCredits(user.credits ?? 0);
        saveStartupSnapshot({ user });
        const profileComplete = getProfileCompletion(user).complete;
        // A banned account goes straight to its appeal screen (KB §18D).
        setCurrentScreen(user.accountStatus === 'banned' ? 'appeal' : profileComplete ? 'discover' : 'onboarding_dating');
        if (profileComplete) {
          const [entitlements, blocked] = await Promise.all([
            WassaaApi.getEntitlements().catch(() => null),
            WassaaApi.listBlocked().catch(() => null)
          ]);
          if (entitlements) {
            setCurrentTier(entitlements.tier);
            setCredits(entitlements.credits);
            setPacks(entitlements.packs);
            if (entitlements.revealLikesCost) setLikesCost(entitlements.revealLikesCost);
            if (entitlements.pricing) setPricing(entitlements.pricing);
            saveStartupSnapshot({
              entitlements: {
                tier: entitlements.tier,
                credits: entitlements.credits,
                packs: entitlements.packs,
                revealLikesCost: entitlements.revealLikesCost ?? likesCost
              }
            });
          }
          if (blocked) {
            setBlockedUsers(blocked);
            saveStartupSnapshot({ blocked });
          }
          WassaaApi.getMatches()
            .then((ms) => { setMatches(ms); saveStartupSnapshot({ matches: ms }); })
            .catch(() => undefined);
        }
      } catch (error) {
        // A rejected session is a sign-out; a dead connection is not.
        if ((error as { status?: number }).status === 401) {
          clearStartupSnapshots();
          setCurrentUser(null);
          setCurrentScreen('splash');
        } else if (restoredAccountId) {
          showToast('Showing your saved profiles — we will refresh when you are back online.');
        }
      } finally {
        setBooting(false);
        pruneStartupSnapshots();
      }
    })();
  }, [showToast]);

  // ---------- Discovery deck ----------
  const loadDeck = useCallback(async () => {
    setDiscoverLoading(true);
    try {
      const res = await WassaaApi.getDiscovery({ limit: 15 });
      setDeck(res.profiles);
      setDeckIndex(0);
      saveStartupSnapshot({ deck: res.profiles });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not refresh profiles');
    } finally {
      setDiscoverLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (currentScreen === 'discover' && currentUser) void loadDeck();
  }, [currentScreen, currentUser, loadDeck]);

  const loadExplore = useCallback(async () => {
    setExploreLoading(true);
    try {
      const res = await WassaaApi.getDiscovery({ limit: 36 });
      setExploreProfiles(res.profiles);
      saveStartupSnapshot({ explore: res.profiles });
    } catch {
      /* browsing is browse-only: keep whatever page is already on screen */
    } finally {
      setExploreLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentScreen === 'explore' && currentUser && exploreProfiles.length === 0) void loadExplore();
  }, [currentScreen, currentUser, exploreProfiles.length, loadExplore]);

  const openProfile = useCallback((profile: UserProfile, origin: ScreenId) => {
    setLastInteractedProfile(profile);
    setProfileOrigin(origin);
    setCurrentScreen('profile_view');
  }, []);

  const currentDiscoverProfile = deck[deckIndex];
  const nextDiscoverProfile = deck[deckIndex + 1];

  // Warm the next couple of cards so a swipe never waits on the network.
  useEffect(() => {
    preloadImages(deck.slice(deckIndex + 1, deckIndex + 3).map((profile) => profile.photos[0]), 2);
  }, [deck, deckIndex]);

  // ---------- Swipe handlers (server-authoritative) ----------
  const advanceDeck = useCallback(() => setDeckIndex((i) => i + 1), []);

  const handleSwipeLeft = useCallback(async (profile: UserProfile) => {
    setLastInteractedProfile(profile);
    advanceDeck();
    track('pass_sent');
    try { await WassaaApi.pass(profile.id); } catch { /* pass is best-effort */ }
  }, [advanceDeck]);

  const handleSwipeRight = useCallback(async (profile: UserProfile) => {
    setLastInteractedProfile(profile);
    try {
      const res = await WassaaApi.like(profile.id);
      track('like_sent', { kind: 'like', is_match: res.isMatch });
      if (res.isMatch) {
        track('match_created', { source: 'discover' });
        if (res.match) setPendingMatch({ id: res.match.id, partner: profile });
        setCurrentScreen('match_screen');
        WassaaApi.getMatches().then(setMatches).catch(() => undefined);
      } else {
        showToast(`Liked ${profile.name}`);
      }
    } catch (err) {
      const e = err as Error & { code?: string };
      if (e.code === 'LIKE_LIMIT') showToast(e.message || 'Daily like limit reached — 1 credit per extra swipe');
      else handleApiError(err, 'Could not send your like.');
    }
    advanceDeck();
  }, [advanceDeck, showToast, handleApiError]);

  // ---------- Matches & chat polling ----------
  const refreshMatches = useCallback(async () => {
    try {
      const ms = await WassaaApi.getMatches();
      setMatches(ms);
      saveStartupSnapshot({ matches: ms });
    } catch { /* silent */ }
  }, []);

  // ---------- Notification badge ----------
  // One cheap poll keeps the bell honest on every screen; the notifications
  // screen loads its own full feed when it opens.
  const refreshNotificationBadge = useCallback(async () => {
    try {
      const res = await fetchNotifications({ limit: 1, offset: 0, unreadOnly: true });
      setNotificationsUnread(res.unreadCount);
    } catch { /* the badge keeps its last value */ }
  }, []);

  useEffect(() => {
    if (!currentUser) { setNotificationsUnread(0); return; }
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await fetchNotifications({ limit: 1, offset: 0, unreadOnly: true });
        if (!cancelled) setNotificationsUnread(res.unreadCount);
      } catch { /* a missed poll must never surface an error */ }
    };
    void tick();
    const timer = window.setInterval(tick, 30000);
    const onVisible = () => { if (document.visibilityState === 'visible') void tick(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [currentUser?.id]);

  // ---------- First-run swipe teaching ----------
  const swipeHintKey = currentUser ? `wassaa.swipe-hint.v1.${currentUser.id}` : '';
  useEffect(() => {
    if (!swipeHintKey) { setShowSwipeHint(false); return; }
    try {
      setShowSwipeHint(window.localStorage.getItem(swipeHintKey) !== '1');
    } catch {
      setShowSwipeHint(false);
    }
  }, [swipeHintKey]);

  const openNotifications = useCallback(() => {
    setNotificationsOrigin((prev) => (currentScreen === 'notifications' ? prev : currentScreen));
    setCurrentScreen('notifications');
  }, [currentScreen]);

  const dismissSwipeHint = useCallback(() => {
    setShowSwipeHint(false);
    if (!swipeHintKey) return;
    try { window.localStorage.setItem(swipeHintKey, '1'); } catch { /* private mode: show it again next launch */ }
  }, [swipeHintKey]);

  // The first real decision teaches the gesture — no need to make them dismiss it.
  useEffect(() => {
    if (showSwipeHint && deckIndex > 0) dismissSwipeHint();
  }, [deckIndex, showSwipeHint, dismissSwipeHint]);

  // Likes are a credit feature: the endpoint reports locked+price first, and
  // only charges when we explicitly ask for the reveal.
  useEffect(() => {
    if (currentScreen !== 'matches_list') return;
    let cancelled = false;
    (async () => {
      try {
        const res = await WassaaApi.getLikesReceived();
        if (cancelled) return;
        setLikesLocked(res.locked);
        if (res.cost) setLikesCost(res.cost);
        setLikesReceived(res.locked ? [] : res.likes);
      } catch { if (!cancelled) setLikesReceived([]); }
    })();
    return () => { cancelled = true; };
  }, [currentScreen]);

  const handleRevealLikes = useCallback(async () => {
    try {
      const res = await WassaaApi.getLikesReceived({ reveal: true });
      setLikesLocked(res.locked);
      setLikesReceived(res.likes);
      if (res.locked) return;
      showToast('Likes unlocked for the next 24 hours.');
      if (typeof res.likes !== 'undefined') void WassaaApi.getEntitlements().then((ens) => setCredits(ens.credits)).catch(() => undefined);
    } catch (err) {
      handleApiError(err, 'Could not unlock likes.');
    }
  }, [showToast, handleApiError]);

  const handleLikeBack = useCallback(async (profile: UserProfile) => {
    try {
      const result = await WassaaApi.like(profile.id);
      track('like_sent', { kind: 'like', is_match: result.isMatch });
      setLikesReceived((prev) => prev.filter((item) => item.id !== profile.id));
      await refreshMatches();
      if (result.isMatch) {
        track('match_created', { source: 'likes_received' });
        setLastInteractedProfile(profile);
        if (result.match) setPendingMatch({ id: result.match.id, partner: profile });
        setCurrentScreen('match_screen');
      } else {
        showToast(`You liked ${profile.name} back.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not like this profile.');
    }
  }, [refreshMatches, showToast]);

  useEffect(() => {
    if (!['matches_list', 'messages', 'chat', 'notifications'].includes(currentScreen)) return;
    void refreshMatches();
    const t = setInterval(refreshMatches, 30000);
    return () => { clearInterval(t); };
  }, [currentScreen, refreshMatches]);

  // Load messages and join the authorized match channel. Polling is a fallback
  // for realtime outages and a low-frequency recovery sync.
  useEffect(() => {
    if (currentScreen !== 'chat' || !activeMatchId) return;
    let cancelled = false;
    let realtimeActive = false;
    let stopRealtime: (() => void) | undefined;
    let pulling = false;
    lastMessageTs.current = undefined;
    setActiveMessages([]);

    const pull = async (initial = false) => {
      if (pulling) return;
      pulling = true;
      try {
        const previousTs = lastMessageTs.current;
        const overlapTs = !initial && previousTs
          ? new Date(Math.max(0, Date.parse(previousTs) - 2000)).toISOString()
          : undefined;
        const res = await WassaaApi.getMessages(activeMatchId, initial ? undefined : overlapTs);
        if (cancelled) return;
        const fresh = res.messages;
        if (initial) {
          setActiveMessages(fresh);
          lastMessageTs.current = fresh.length ? fresh[fresh.length - 1].createdAt : undefined;
          await WassaaApi.markRead(activeMatchId).catch(() => undefined);
          // Reading the thread also clears its bells: a badge that keeps
          // counting a message you just read is worse than no badge.
          void markThreadRead(activeMatchId).then(refreshNotificationBadge).catch(() => undefined);
        } else if (fresh.length) {
          setActiveMessages((prev) => {
            const have = new Set(prev.map((m) => m.id));
            const add = fresh.filter((m) => !have.has(m.id));
            return add.length ? [...prev, ...add] : prev;
          });
          const newest = fresh[fresh.length - 1].createdAt;
          if (!lastMessageTs.current || Date.parse(newest) > Date.parse(lastMessageTs.current)) lastMessageTs.current = newest;
          await WassaaApi.markRead(activeMatchId).catch(() => undefined);
          void markThreadRead(activeMatchId).then(refreshNotificationBadge).catch(() => undefined);
          void refreshMatches();
        }
      } catch { /* silent */ }
      finally { pulling = false; }
    };

    void (async () => {
      await pull(true);
      if (cancelled) return;
      try {
        stopRealtime = await subscribeToMatch(activeMatchId, () => { void pull(false); }, (status) => {
          realtimeActive = status === 'SUBSCRIBED';
        });
        if (cancelled) stopRealtime();
        else void pull(false); // close the fetch/subscribe race
      } catch {
        realtimeActive = false;
      }
    })();
    let pollTimer = 0;
    const poll = () => {
      void pull(false);
      pollTimer = window.setTimeout(poll, realtimeActive ? 30000 : 5000);
    };
    pollTimer = window.setTimeout(poll, 5000);
    return () => { cancelled = true; clearTimeout(pollTimer); stopRealtime?.(); };
  }, [currentScreen, activeMatchId, refreshMatches, refreshNotificationBadge]);

  const activeMatch = matches.find((m) => m.id === activeMatchId);
  const chatPartner = activeChatPartner || activeMatch?.profile;

  const openMatch = useCallback(async (id: string, partner?: UserProfile, origin: ScreenId = 'messages') => {
    track('chat_opened', { origin });
    setActiveMatchId(id);
    if (partner) setActiveChatPartner(partner);
    else {
      const m = matches.find((x) => x.id === id);
      if (m) setActiveChatPartner(m.profile);
    }
    setCurrentScreen('chat');
  }, [matches]);

  const blockedUserIds = blockedUsers.map((b) => b.id);

  // Cold open: message someone you are not matched with yet. Creates the
  // thread (no charge to open it) on the server, then opens it like any chat.
  const handleStartDirectChat = useCallback(async (profile: UserProfile, origin: ScreenId = 'profile_view') => {
    if (blockedUserIds.includes(profile.id)) { showToast('Cannot message a blocked contact.'); return; }
    try {
      const { matchId, partner } = await WassaaApi.openDirectThread(profile.id);
      const fresh = partner || profile;
      await openMatch(matchId, fresh, origin);
      void refreshMatches();
    } catch (err) {
      handleApiError(err, 'Could not start this chat.');
    }
  }, [blockedUserIds, openMatch, handleApiError, refreshMatches]);

  // ---------- Sending ----------
  const handleSendMessage = useCallback(async (text: string): Promise<boolean> => {
    if (!activeMatchId) return false;
    const partner = chatPartner;
    if (partner && blockedUserIds.includes(partner.id)) { showToast('Cannot message a blocked contact.'); return false; }
    try {
      const { message: msg, balance } = await WassaaApi.sendMessage(activeMatchId, { kind: 'text', text });
      if (msg) {
        setActiveMessages((prev) => [...prev, msg]);
        lastMessageTs.current = msg.createdAt;
      }
      track('message_sent', { kind: 'text' });
      if (typeof balance === 'number') setCredits(balance);
      void refreshMatches();
      return true;
    } catch (err) {
      handleApiError(err, 'Message failed to send');
      return false;
    }
  }, [activeMatchId, chatPartner, blockedUserIds, handleApiError, refreshMatches]);

  const handleSendPhoto = useCallback(async (file: File) => {
    if (!activeMatchId) return;
    if (file.size > 8 * 1024 * 1024) { showToast('Choose an image under 8 MB.'); return; }
    const partner = chatPartner;
    if (partner && blockedUserIds.includes(partner.id)) { showToast('Cannot message a blocked contact.'); return; }
    try {
      const prepared = await preparePhoto(file);
      const mediaUrl = await WassaaApi.uploadImage('chat_photo', prepared);
      if (!mediaUrl) throw new Error('Private photo sharing is unavailable until secure storage is configured.');
      const { message: msg, balance } = await WassaaApi.sendMessage(activeMatchId, { kind: 'photo', mediaUrl });
      if (msg) setActiveMessages((prev) => [...prev, msg]);
      track('message_sent', { kind: 'photo' });
      if (typeof balance === 'number') setCredits(balance);
      showToast('Photo shared!');
    } catch (err) {
      handleApiError(err, 'Photo failed');
    }
  }, [activeMatchId, chatPartner, blockedUserIds, showToast, handleApiError]);

  // ---------- Blocks / reports ----------
  const handleBlockUser = useCallback(async (partner: UserProfile, reason: string) => {
    try {
      await WassaaApi.block(partner.id, reason);
      setBlockedUsers((prev) => prev.some((b) => b.id === partner.id)
        ? prev
        : [...prev, { id: partner.id, name: partner.name, reason, date: new Date().toISOString() }]);
      showToast(`Blocked ${partner.name}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Block failed');
    }
  }, [showToast]);

  const handleUnblockUser = useCallback(async (id: string) => {
    try {
      await WassaaApi.unblock(id);
      setBlockedUsers((prev) => prev.filter((b) => b.id !== id));
      showToast('Contact unblocked');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unblock failed');
    }
  }, [showToast]);

  const handleReportUser = useCallback(async (params: { category: ReportCategoryKey; categoryLabel: string; details: string; alsoBlock: boolean; messageId?: string }) => {
    const partner = chatPartner || lastInteractedProfile;
    if (!partner) { showToast('Nothing to report.'); return; }
    try {
      await WassaaApi.submitReport({
        reportedUserId: partner.id,
        category: params.category,
        categoryLabel: params.categoryLabel,
        details: params.details,
        alsoBlock: params.alsoBlock,
        serviceBranch: partner.service,
        // Chat reports carry the conversation evidence so admins can review the
        // full DM history behind the report (KB §18D).
        matchId: chatPartner ? activeMatchId || undefined : undefined,
        messageId: params.messageId
      });
      if (params.alsoBlock) await handleBlockUser(partner, `Reported for ${params.categoryLabel}`);
      showToast('Report submitted. Our team will review it.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Report failed');
    }
  }, [chatPartner, lastInteractedProfile, activeMatchId, handleBlockUser, showToast]);

  // ---------- Profile updates ----------
  const handleUpdateUser = useCallback(async (updated: UserProfile): Promise<boolean> => {
    try {
      const saved = await WassaaApi.updateProfile(updated);
      if (updated.matchPreferences) {
        await WassaaApi.updatePreferences(updated.matchPreferences);
      }
      const merged = updated.matchPreferences
        ? { ...saved, matchPreferences: updated.matchPreferences }
        : saved;
      setCurrentUser((prev) => (prev ? { ...prev, ...merged } : merged));
      saveStartupSnapshot({ user: merged });
      showToast('Profile saved');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save profile');
      return false;
    }
  }, [showToast]);

  const handleDeleteAccount = useCallback(async () => {
    try {
      await WassaaApi.deleteAccount();
      clearStartupSnapshots();
      resetAnalytics();
      setCurrentUser(null);
      setMatches([]);
      setDeck([]);
      showToast('Your account has been permanently deleted.');
      setCurrentScreen('splash');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Deletion failed');
    }
  }, [showToast]);

  const handleSignOut = useCallback(async () => {
    // Revoke the Supabase refresh token before dropping local state. The legacy
    // `wassaa_session_token` shim is not the active session store, so relying on
    // it left the user signed in after "Sign out".
    try { await signOut(); } catch { clearSession(); }
    clearStartupSnapshots();
    resetAnalytics();
    setCurrentUser(null);
    setMatches([]);
    setDeck([]);
    setLikesReceived([]);
    setActiveMessages([]);
    setActiveMatchId('');
    setActiveChatPartner(null);
    setCurrentScreen('splash');
    showToast('Signed out.');
  }, [showToast]);

  // ---------- Billing: credit packs (KB §18E) ----------
  const loadOnboardingPacks = useCallback(async (): Promise<void> => {
    const entitlements = await WassaaApi.getEntitlements();
    setCurrentTier(entitlements.tier);
    setCredits(entitlements.credits);
    setPacks(entitlements.packs);
    if (entitlements.revealLikesCost) setLikesCost(entitlements.revealLikesCost);
    if (entitlements.pricing) setPricing(entitlements.pricing);
  }, []);

  const handleSelectPack = useCallback(async (packId: string) => {
    const pack = packs.find((p) => p.id === packId);
    if (!pack) { showToast('Unknown credit pack.'); return; }
    // Open synchronously from the click so popup blockers do not discard checkout
    // after the network request resolves.
    const checkoutWindow = window.open('about:blank', '_blank');
    if (checkoutWindow) checkoutWindow.opener = null;
    try {
      showToast(`Starting secure checkout for ${pack.credits} credits…`);
      const res = await WassaaApi.checkout(packId);
      if (res.authorizationUrl) {
        if (checkoutWindow) checkoutWindow.location.replace(res.authorizationUrl);
        else {
          window.location.assign(res.authorizationUrl);
          return;
        }
        showToast('Complete payment in the Paystack window. Your credits appear here automatically.');
        for (let attempt = 0; attempt < 40; attempt++) {
          await new Promise((resolve) => window.setTimeout(resolve, 3000));
          try {
            const activation = await WassaaApi.activate(res.reference);
            setCredits(activation.credits);
            showToast(`${activation.credits} credits added — your matches are waiting.`);
            return;
          } catch (error) {
            if (!(error instanceof Error) || !error.message.includes('Payment not confirmed yet')) throw error;
          }
        }
        showToast('Payment is still processing. Your credits will appear shortly — reopen the store to refresh.');
        return;
      }
      checkoutWindow?.close();
      await WassaaApi.sandboxComplete(res.reference);
      const act = await WassaaApi.activate(res.reference);
      setCredits(act.credits);
      showToast(`${act.credits} credits added (sandbox).`);
    } catch (err) {
      checkoutWindow?.close();
      handleApiError(err, 'Checkout failed');
    }
  }, [packs, showToast, handleApiError]);

  const handleBoost = useCallback(async () => {
    try {
      const res = await WassaaApi.boost();
      setCredits(res.balance);
      showToast('Boost active — you are top of the deck for 1 hour.');
    } catch (err) {
      handleApiError(err, 'Boost failed.');
    }
  }, [showToast, handleApiError]);

  // ---------- Appeal (restricted or banned accounts) ----------
  const [appealBusy, setAppealBusy] = useState(false);
  const handleSubmitAppeal = useCallback(async (note: string) => {
    setAppealBusy(true);
    try {
      await WassaaApi.submitAppeal(note);
      showToast('Appeal submitted — our team will review it.');
      const fresh = await WassaaApi.fetchSession().catch(() => null);
      if (fresh) setCurrentUser(fresh);
    } catch (err) {
      handleApiError(err, 'Could not submit your appeal.');
    } finally {
      setAppealBusy(false);
    }
  }, [showToast, handleApiError]);

  // ---------- Sign-in ----------
  // A verified email (or Google, which verifies the address for us) is the only
  // requirement to enter the app. Phone verification is an optional extra.
  const enterWithProfile = useCallback((profile: UserProfile, method: 'email' | 'google') => {
    const user = profile.name === 'New member' ? { ...profile, name: '' } : profile;
    setCurrentUser(user);
    identifyUser(user);
    setCredits(user.credits ?? 0);
    saveStartupSnapshot({ user });
    const complete = getProfileCompletion(user).complete;
    track('sign_in_completed', { method, onboarding_complete: complete });
    setCurrentScreen(user.accountStatus === 'banned' ? 'appeal' : complete ? 'discover' : 'onboarding_dating');
    if (complete) {
      void WassaaApi.getEntitlements().then((entitlements) => {
        setCurrentTier(entitlements.tier);
        setCredits(entitlements.credits);
        setPacks(entitlements.packs);
        if (entitlements.revealLikesCost) setLikesCost(entitlements.revealLikesCost);
        if (entitlements.pricing) setPricing(entitlements.pricing);
      }).catch(() => undefined);
      void WassaaApi.listBlocked().then(setBlockedUsers).catch(() => undefined);
      void WassaaApi.getMatches().then(setMatches).catch(() => undefined);
    }
  }, []);

  const handleEmailVerified = useCallback((profile: UserProfile) => {
    enterWithProfile(profile, 'email');
  }, [enterWithProfile]);

  const handleOpenPasswordReset = useCallback(() => {
    clearPasswordRecovery();
    setRecoveryMode(false);
    setAuthRedirectError(null);
    setEmailAuthMode('signin');
    setCurrentScreen('password_reset');
  }, []);

  const handlePasswordResetBack = useCallback(async () => {
    if (recoveryMode) {
      clearPasswordRecovery();
      try { await signOut(); } catch { clearSession(); }
      clearStartupSnapshots();
      setCurrentUser(null);
      setRecoveryMode(false);
    }
    setAuthRedirectError(null);
    setEmailAuthMode('signin');
    setCurrentScreen('email_verify');
  }, [recoveryMode]);

  const handleRestartPasswordReset = useCallback(async () => {
    clearPasswordRecovery();
    try { await signOut(); } catch { clearSession(); }
    clearStartupSnapshots();
    setCurrentUser(null);
    setRecoveryMode(false);
    setAuthRedirectError(null);
    setEmailAuthMode('signin');
    setCurrentScreen('password_reset');
  }, []);

  const handlePasswordResetComplete = useCallback(async () => {
    completePasswordRecovery();
    setRecoveryMode(false);
    setAuthRedirectError(null);
    try {
      const user = await WassaaApi.fetchSession();
      if (user) {
        enterWithProfile(user, 'email');
        showToast('Password updated. You are signed in.');
        return;
      }
    } catch { /* fall through to the sign-in form */ }
    setEmailAuthMode('signin');
    setCurrentScreen('email_verify');
    showToast('Password updated. Sign in with your new password.');
  }, [enterWithProfile, showToast]);

  const handleGoogleCredential = useCallback(async (credential: string, nonce: string) => {
    if (googleBusy) return;
    setGoogleBusy(true);
    try {
      const result = await WassaaApi.signInWithGoogle(credential, nonce);
      if (!result.user) throw new Error('Google sign-in did not return a Wassaa profile. Try again.');
      enterWithProfile(result.user, 'google');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Google sign-in failed. Try again.');
    } finally {
      setGoogleBusy(false);
    }
  }, [enterWithProfile, googleBusy, showToast]);

  const signedIn = Boolean(currentUser);

  // Screen-level funnel: the app has no URL router, so each shell screen is a
  // step PostHog can build funnels and retention from.
  useEffect(() => {
    if (booting) return;
    track('screen_viewed', { screen: currentScreen, signed_in: signedIn });
  }, [currentScreen, booting, signedIn]);

  const handlePhoneLinked = useCallback((profile: UserProfile) => {
    setCurrentUser(profile);
    setCurrentScreen('settings');
    showToast('Phone verified. Your trust badge is active.');
  }, [showToast]);

  // ---------- Rendering ----------

  // Boot loading state
  if (booting) {
    return (
      <div className="min-h-[100dvh] bg-[#F7F5F0] flex items-center justify-center">
        <span className="font-['Cormorant_Garamond',serif] font-semibold text-2xl tracking-[0.12em] text-[#B85A3C]">WASSAA</span>
      </div>
    );
  }

  // Screens where the bottom navigation dock is visible. A conversation is
  // deliberately absent: opening a DM takes the whole screen.
  const showTabs = ['discover', 'explore', 'matches_list', 'messages', 'notifications', 'settings_privacy', 'settings', 'subscription_plans'].includes(currentScreen) && currentUser;

  // The bell lives in the top-right of each tab header rather than the dock:
  // notifications are an interruption surface, not a place you visit.
  const headerAction = currentUser ? (
    <NotificationBell unreadCount={notificationsUnread} onClick={openNotifications} />
  ) : undefined;

  // Screens that are full-bleed (no padding/centering from shell)
  const isFullBleed = ['splash', 'signup', 'email_verify', 'password_reset', 'match_screen', 'chat', 'profile_view'].includes(currentScreen);
  // Swipe fills the remaining viewport above the dock so its header, card and
  // Like/Pass actions all fit without scrolling.
  const fillsViewport = currentScreen === 'discover';

  return (
    <div className="min-h-[100dvh] bg-[#F7F5F0] text-[#1A1816] flex flex-col font-['Plus_Jakarta_Sans',sans-serif]">

      {/* Toast notification */}
      {toast && (
        <div className="toast">
          <div className="toast-pill" role="status" aria-live="polite">
            <CheckCircle2 className="w-[18px] h-[18px] text-[#7FD1AE] shrink-0" />
            <span>{toast}</span>
          </div>
        </div>
      )}

      {/* Restriction notice: browsing stays open, interactions are blocked server-side */}
      {currentUser && currentScreen !== 'appeal' && currentScreen !== 'splash' && currentUser.accountStatus === 'restricted' && (
        <div className="w-full flex items-center gap-2 px-4 py-2.5 bg-[#FBEFE6] border-b border-[#E8D9CE] text-[#8A4B32] text-xs">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span className="flex-1">Your account is restricted — you can browse, but not like or message.</span>
          <button type="button" onClick={() => setCurrentScreen('appeal')} className="underline font-semibold shrink-0">Appeal</button>
        </div>
      )}

      {/* Main content area */}
      <main className={`flex min-h-0 flex-1 flex-col ${isFullBleed ? '' : 'items-center'}`}>
        <div className={`w-full flex flex-col ${isFullBleed ? 'flex-1' : `screen ${showTabs ? 'screen-docked' : ''} ${fillsViewport ? 'screen-fill' : ''}`}`}>
          {!currentUser ? (
            <>
              {currentScreen === 'splash' && (
                <SplashScreen
                  onCreateAccount={() => { setEmailAuthMode('signup'); setCurrentScreen('signup'); }}
                  onLogIn={() => { setEmailAuthMode('signin'); setCurrentScreen('email_verify'); }}
                />
              )}

              {currentScreen === 'signup' && (
                <AuthLayout onBack={() => setCurrentScreen('splash')}>
                  <SignUpScreen
                    onContinueEmail={() => { setEmailAuthMode('signup'); setCurrentScreen('email_verify'); }}
                    onLogIn={() => { setEmailAuthMode('signin'); setCurrentScreen('email_verify'); }}
                    onGoogleCredential={handleGoogleCredential}
                    onGoogleError={showToast}
                    googleBusy={googleBusy}
                  />
                </AuthLayout>
              )}

              {currentScreen === 'email_verify' && (
                <AuthLayout onBack={() => setCurrentScreen('signup')}>
                  <EmailVerificationScreen
                    key={emailAuthMode}
                    mode={emailAuthMode}
                    onVerified={handleEmailVerified}
                    onGoogleCredential={handleGoogleCredential}
                    onGoogleError={showToast}
                    googleBusy={googleBusy}
                    onSwitchMode={() => setEmailAuthMode((mode) => mode === 'signup' ? 'signin' : 'signup')}
                    onForgotPassword={handleOpenPasswordReset}
                  />
                </AuthLayout>
              )}

              {currentScreen === 'password_reset' && (
                <AuthLayout onBack={() => void handlePasswordResetBack()}>
                  <PasswordResetScreen
                    key={recoveryMode ? 'recovery' : `request-${authRedirectError || 'clean'}`}
                    mode={recoveryMode ? 'recovery' : 'request'}
                    initialError={recoveryMode ? null : authRedirectError}
                    onBack={() => void handlePasswordResetBack()}
                    onRestartRequest={() => void handleRestartPasswordReset()}
                    onComplete={handlePasswordResetComplete}
                  />
                </AuthLayout>
              )}
            </>
          ) : (
            <div className={`w-full ${isFullBleed || fillsViewport ? 'min-h-0 flex-1 flex flex-col' : ''}`}>
              {currentScreen === 'splash' && (
                <SplashScreen
                  onCreateAccount={() => setCurrentScreen('profession')}
                  onLogIn={() => setCurrentScreen('discover')}
                />
              )}

              {currentScreen === 'profession' && (
                <ProfessionSelectionScreen
                  onBack={() => setCurrentScreen('splash')}
                  onNext={(category, isUniform) => {
                    setCurrentUser((prev) => (prev ? ({ ...prev, professionCategory: category } as UserProfile) : prev));
                    setCurrentScreen(isUniform ? 'service' : 'profile_setup');
                  }}
                />
              )}

              {currentScreen === 'service' && (
                <ServiceSelectionScreen
                  onBack={() => setCurrentScreen('profession')}
                  onNext={(service) => {
                    setCurrentUser((prev) => (prev ? ({ ...prev, service } as UserProfile) : prev));
                    setCurrentScreen('profile_setup');
                  }}
                />
              )}

              {currentScreen === 'profile_setup' && (
                <ProfileSetupScreen
                  onBack={() => setCurrentScreen('profession')}
                  onNext={(data) => {
                    setCurrentUser((prev) => (prev ? ({ ...prev, ...data } as UserProfile) : prev));
                    setIdentityOrigin('profile_setup');
                    setCurrentScreen('identity_verify');
                  }}
                />
              )}

              {currentScreen === 'identity_verify' && (
                <IdentityVerificationScreen
                  uniformed={['Military', 'Police', 'Paramilitary'].includes(currentUser?.professionCategory || '')}
                  onBack={() => setCurrentScreen(identityOrigin)}
                  onContinue={() => {
                    void handleUpdateUser({
                      ...(currentUser as UserProfile),
                      verification: { ...currentUser!.verification, status: 'pending' }
                    });
                    showToast('Documents submitted. We will review them shortly.');
                    setCurrentScreen(identityOrigin === 'profile_setup' ? 'discover' : 'settings_privacy');
                  }}
                />
              )}

              {currentScreen === 'onboarding_dating' && (
                <RealDatingOnboardingFlow
                  initialUser={currentUser}
                  packs={packs}
                  credits={credits}
                  onLoadPacks={loadOnboardingPacks}
                  onBuyPack={(packId) => void handleSelectPack(packId)}
                  onComplete={async (updatedProfile) => {
                    setCurrentUser(updatedProfile);
                    identifyUser(updatedProfile);
                    if (await handleUpdateUser(updatedProfile)) {
                      track('onboarding_completed');
                      setCurrentScreen('discover');
                      showToast("You're all set — fresh profiles land in Swipe.");
                    }
                  }}
                />
              )}

              {currentScreen === 'discover' && (
                <DiscoverScreen
                  currentProfile={currentDiscoverProfile}
                  nextProfile={nextDiscoverProfile}
                  credits={credits}
                  headerAction={headerAction}
                  loading={discoverLoading}
                  showSwipeHint={showSwipeHint && Boolean(currentDiscoverProfile)}
                  onDismissSwipeHint={dismissSwipeHint}
                  onSwipeLeft={handleSwipeLeft}
                  onSwipeRight={handleSwipeRight}
                  onOpenProfile={(profile) => openProfile(profile, 'discover')}
                  onOpenFilter={() => setCurrentScreen('settings')}
                  onOpenStore={openStore}
                  onResetDeck={loadDeck}
                />
              )}

              {currentScreen === 'explore' && (
                <ExploreScreen
                  profiles={exploreProfiles}
                  loading={exploreLoading}
                  headerAction={headerAction}
                  onOpenProfile={(profile) => openProfile(profile, 'explore')}
                  onRefresh={() => void loadExplore()}
                  onOpenFilter={() => setCurrentScreen('settings')}
                  onDiscover={() => setCurrentScreen('discover')}
                />
              )}

              {currentScreen === 'profile_view' && (
                <ProfileDetailScreen
                  profile={lastInteractedProfile || currentDiscoverProfile || undefined as unknown as UserProfile}
                  onBack={() => setCurrentScreen(profileOrigin)}
                  onSwipeLeft={(profile) => { void handleSwipeLeft(profile); setCurrentScreen(profileOrigin); }}
                  onSwipeRight={(profile) => { void handleSwipeRight(profile); setCurrentScreen(profileOrigin); }}
                  onStartChat={(profile) => { void handleStartDirectChat(profile, profileOrigin); }}
                />
              )}

              {currentScreen === 'match_screen' && (
                <MatchCelebrationScreen
                  userA={currentUser}
                  userB={lastInteractedProfile || currentUser}
                  onStartChat={() => {
                    setChatOrigin('messages');
                    if (pendingMatch) {
                      void openMatch(pendingMatch.id, pendingMatch.partner, 'match_screen');
                      setPendingMatch(null);
                      return;
                    }
                    const newest = matches[0];
                    if (newest) void openMatch(newest.id, newest.profile, 'match_screen');
                    else setCurrentScreen('matches_list');
                  }}
                  onKeepExploring={() => setCurrentScreen('discover')}
                />
              )}

              {currentScreen === 'chat' && (
                <ChatScreen
                  partner={chatPartner || (currentUser as UserProfile)}
                  currentUserId={currentUser.id}
                  messages={activeMessages}
                  isBlocked={chatPartner ? blockedUserIds.includes(chatPartner.id) : false}
                  credits={credits}
                  onOpenStore={openStore}
                  onBack={() => setCurrentScreen(chatOrigin)}
                  onSendMessage={handleSendMessage}
                  onSendPhoto={(file) => { void handleSendPhoto(file); }}
                  onBlockUser={handleBlockUser}
                  onReportUser={handleReportUser}
                  onUnblockUser={(partner) => void handleUnblockUser(partner.id)}
                  onViewProfile={(partner) => openProfile(partner, 'chat')}
                  pricing={pricing}
                />
              )}

              {currentScreen === 'matches_list' && (
                <MatchesListScreen
                  headerAction={headerAction}
                  matches={matches}
                  likesReceived={likesReceived}
                  canSeeLikes={!likesLocked}
                  likesLocked={likesLocked}
                  likesCost={likesCost}
                  onRevealLikes={() => void handleRevealLikes()}
                  onSelectMatch={(id) => { setChatOrigin('matches_list'); void openMatch(id, undefined, 'matches_list'); }}
                  onLikeBack={(profile) => { void handleLikeBack(profile); }}
                  onOpenUpgrade={openStore}
                  onDiscover={() => setCurrentScreen('discover')}
                  suggestions={deck.filter((p) => !matches.some((m) => m.profile.id === p.id)).slice(0, 8)}
                  onOpenSuggestion={(profile) => openProfile(profile, 'matches_list')}
                />
              )}

              {currentScreen === 'messages' && (
                <MatchesListScreen
                  variant="messages"
                  headerAction={headerAction}
                  matches={matches}
                  onSelectMatch={(id) => { setChatOrigin('messages'); void openMatch(id, undefined, 'messages'); }}
                  onDiscover={() => setCurrentScreen('discover')}
                  suggestions={deck.filter((p) => !matches.some((m) => m.profile.id === p.id)).slice(0, 8)}
                  onOpenSuggestion={(profile) => openProfile(profile, 'messages')}
                />
              )}

              {(currentScreen === 'settings_privacy' || currentScreen === 'settings') && (
                <SettingsPrivacyScreen
                  view={currentScreen === 'settings' ? 'settings' : 'profile'}
                  headerAction={headerAction}
                  currentUser={currentUser}
                  credits={credits}
                  blockedUsersList={blockedUsers}
                  onUpdatePrivacy={async (newPrivacy) => {
                    try {
                      const saved = await WassaaApi.updatePrivacy(newPrivacy);
                      setCurrentUser((prev) => (prev ? { ...prev, privacy: saved } : prev));
                      showToast('Privacy preferences updated');
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Update failed');
                    }
                  }}
                  onOpenUpgrade={() => setCurrentScreen('subscription_plans')}
                  onUnblockUser={handleUnblockUser}
                  onSignOut={handleSignOut}
                  onLogOut={handleSignOut}
                  onUpdateUser={handleUpdateUser}
                  onDeleteAccount={handleDeleteAccount}
                  onVerifyPhone={() => setCurrentScreen('phone_verify')}
                  onOpenIdentityVerify={() => { setIdentityOrigin('settings_privacy'); setCurrentScreen('identity_verify'); }}
                  onOpenSettings={() => setCurrentScreen('settings')}
                  onBackToProfile={() => setCurrentScreen('settings_privacy')}
                />
              )}

              {currentScreen === 'phone_verify' && (
                <PhoneVerificationScreen
                  onBack={() => setCurrentScreen('settings')}
                  onVerified={handlePhoneLinked}
                  onSkip={() => setCurrentScreen('settings')}
                />
              )}

              {currentScreen === 'notifications' && (
                <NotificationsScreen
                  currentUser={currentUser}
                  unreadCount={notificationsUnread}
                  onUnreadCountChange={setNotificationsUnread}
                  onOpenThread={(threadId) => { setChatOrigin('notifications'); void openMatch(threadId, undefined, 'notifications'); }}
                  onOpenProfile={(actorId) => { void openProfile({ id: actorId, name: '', photos: [] } as UserProfile, 'notifications'); }}
                  onBack={() => setCurrentScreen(notificationsOrigin)}
                />
              )}
              {currentScreen === 'subscription_plans' && (
                <SubscriptionPlansScreen
                  credits={credits}
                  packs={packs}
                  countryCode={currentUser.countryCode}
                  freeChat={Boolean(currentUser.freeChat)}
                  creditRegionSupported={currentUser.creditRegionSupported !== false}
                  dailyCreditAllowance={currentUser.dailyCreditAllowance ?? 1}
                  onRefreshPacks={loadOnboardingPacks}
                  onSelectPack={(packId) => void handleSelectPack(packId)}
                  onBoost={() => void handleBoost()}
                  onClose={() => setCurrentScreen('discover')}
                />
              )}

              {currentScreen === 'appeal' && (
                <AppealScreen
                  user={currentUser}
                  busy={appealBusy}
                  onSubmit={handleSubmitAppeal}
                  onSignOut={handleSignOut}
                />
              )}
            </div>
          )}
        </div>
      </main>

      {/* Bottom navigation — floating dock, lifted clear of the home indicator */}
      {showTabs && (
        <nav className="dock" aria-label="Primary">
          <div className="dock-inner">
            {([
              { id: 'discover' as ScreenId, icon: Layers, label: 'Swipe' },
              { id: 'explore' as ScreenId, icon: Compass, label: 'Explore' },
              { id: 'matches_list' as ScreenId, icon: Heart, label: 'Matches' },
              { id: 'messages' as ScreenId, icon: MessageSquare, label: 'Messages' },
              { id: 'settings_privacy' as ScreenId, icon: User, label: 'Profile' },
            ] as const).map(({ id, icon: Icon, label }) => {
              const isActive = currentScreen === id ||
                (id === 'discover' && currentScreen === 'profile_view' && profileOrigin === 'discover') ||
                (id === 'explore' && currentScreen === 'profile_view' && profileOrigin === 'explore') ||
                (id === 'messages' && currentScreen === 'chat') ||
                (id === 'settings_privacy' &&
                  ['settings', 'phone_verify'].includes(currentScreen)) ||
                (currentScreen === 'notifications' && id === notificationsOrigin);
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setCurrentScreen(id)}
                  className={`dock-item ${isActive ? 'dock-item-active' : 'hover:text-[#6B665F]'}`}
                >
                  <Icon className="h-6 w-6" strokeWidth={isActive ? 2.3 : 1.7} />
                  <span className="dock-label">{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
