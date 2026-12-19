import {
  ChevronLeft,
  History,
  MessageSquare,
  MousePointer2,
  Palette,
  Pencil,
  Plus,
  Presentation,
  Telescope,
  Workflow,
  X,
} from 'lucide-react';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { addPlanSources, fetchBrief, saveBrief } from '@/lib/agent/story';
import {
  autoConnect,
  clearNewDeck,
  consumeRequest,
  createSession,
  deleteSession,
  openSessionInHost,
  respond,
  sendMessage,
  setActiveSession,
  stopSession,
  useAgentSession,
  useAgentSessions,
  useAgentState,
  useAgentStatus,
  useCreateDeck,
} from '@/lib/agent/use-agent';
import { format, plural, useLocale } from '@/lib/use-locale';
import { cn } from '@/lib/utils';
import type { StoryBrief } from '../../../agent/brief';
import { pickLabel } from '../../../agent/plan-structure';
import {
  applyCommentsPrompt,
  type PatchRequest,
  SLIDE_PLAN_PROMPT,
  slidePatchPrompt,
} from '../../../agent/prompt';
import type { AgentTurnContext, RespondPayload } from '../../../agent/types';
import { BriefForm, type BriefFormProps } from './brief-form';
import { Composer, ContextChip } from './composer';
import { ConnectView } from './connect-view';
import { HistoryView } from './history-view';
import { ModelMenu } from './model-menu';
import { PatchForm } from './patch-form';
import { PermissionMenu } from './permission-menu';
import { Transcript } from './transcript';

const CREATE_THEME_PROMPT =
  'Use the create-theme skill to create a reusable theme. Ask me what it should look like first.';

type SendOptions = { fresh?: boolean; newDeckContext?: boolean };

// Decks where the user left the brief form for the chat. Kept outside the
// panel so that closing and opening it again does not bring the form back.
const choseChat = new Set<string>();

export function AgentPanel({
  context,
  onClose,
  review = null,
}: {
  context: AgentTurnContext;
  onClose: () => void;
  // Set while the deck's plan waits for the user's review.
  review?: { onOpen: () => void } | null;
}) {
  const t = useLocale();
  const { status, loading, connected, provider, model, effort, modelChoices } = useAgentStatus();
  const { sessions, loaded: sessionsLoaded, activeId } = useAgentSessions();
  const session = useAgentSession(activeId);
  const { request, permissionMode, newDeck, handoffs } = useAgentState();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [manage, setManage] = useState(false);
  const [view, setView] = useState<'chat' | 'history'>('chat');
  const [briefOpen, setBriefOpen] = useState(false);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const navigate = useNavigate();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const running = session?.status === 'running';
  const showConnect = !loading && (!connected || manage);

  useEffect(() => {
    if (status) void autoConnect();
  }, [status]);

  const contextRef = useRef(context);
  contextRef.current = context;

  // Arriving at another deck starts a new conversation; the previous one stays
  // in history. Picking a chat from history navigates to its own deck, so it
  // survives this check.
  const slideId = context.slideId ?? null;
  const checkedSlideRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!sessionsLoaded || checkedSlideRef.current === slideId) return;
    checkedSlideRef.current = slideId;
    const active = activeId ? sessions.find((s) => s.id === activeId) : null;
    if (active?.slideId && active.slideId !== slideId) setActiveSession(null);
  }, [slideId, sessionsLoaded, activeId, sessions]);
  const isNewDeck = Boolean(context.slideId) && newDeck === context.slideId;

  // A handoff from another tab can arrive while history shows, naming the active session.
  // biome-ignore lint/correctness/useExhaustiveDependencies: every handoff shows the chat again
  useEffect(() => {
    if (activeId) setView('chat');
  }, [activeId, handoffs]);

  const ensureSession = useCallback(
    async (fresh: boolean) => {
      const current = activeId ? sessions.find((s) => s.id === activeId) : null;
      if (!provider) throw new Error('no agent connected');
      if (!fresh && current && current.status !== 'running' && current.provider === provider.id) {
        return current.id;
      }
      const created = await createSession(provider.id, contextRef.current.slideId ?? null);
      return created.id;
    },
    [activeId, sessions, provider],
  );

  const send = useCallback(
    async (text: string, { fresh = false, newDeckContext = true }: SendOptions = {}) => {
      const trimmed = text.trim();
      // A second agent would edit the same deck alongside the running one.
      if (!trimmed || sendingRef.current || (running && !fresh)) return false;
      sendingRef.current = true;
      setSending(true);
      try {
        const id = await ensureSession(fresh || isNewDeck);
        await sendMessage(
          id,
          trimmed,
          isNewDeck && newDeckContext
            ? { ...contextRef.current, newDeck: true }
            : contextRef.current,
        );
        // Cleared only once accepted: a refused message (a locked plan) stays to resend.
        setDraft('');
        if (isNewDeck) clearNewDeck();
      } catch (err) {
        toast.error(t.agent.toastSendFailed, {
          description: err instanceof Error ? err.message : undefined,
        });
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
      return true;
    },
    [ensureSession, isNewDeck, running, t],
  );

  const createDeck = useCreateDeck();

  const submitBrief = useCallback(
    async (brief: StoryBrief) => {
      const deck = contextRef.current.slideId;
      if (!deck) throw new Error('Open or create a deck first.');
      await saveBrief(deck, brief, activeId);
      choseChat.add(deck);
      setBriefOpen(false);
      // A story brief already says how to draft the deck, so the blank-deck
      // create-slide instructions stay out of it.
      await send(SLIDE_PLAN_PROMPT, { newDeckContext: false });
    },
    [send, activeId],
  );
  const submitPatch = useCallback(
    async (patch: PatchRequest) => {
      const deck = contextRef.current.slideId;
      if (!deck) throw new Error('Open the deck first.');
      if (patch.sources.length) await addPlanSources(deck, patch.sources, activeId);
      setBriefOpen(false);
      if (await send(slidePatchPrompt(patch))) return;
      const cause = running ? 'this chat is running a turn' : 'another message is still sending';
      toast.error(`The patch was not sent: ${cause}. Send it again when it ends.`, {
        description: patch.sources.length ? 'Its new sources are already in the plan.' : undefined,
      });
    },
    [send, activeId, running],
  );
  const briefForm = useMemo<BriefFormProps>(
    () => ({
      slideId: context.slideId ?? null,
      providerId: provider?.id ?? null,
      permissionMode,
      onSubmit: submitBrief,
    }),
    [context.slideId, provider?.id, permissionMode, submitBrief],
  );

  const [planned, setPlanned] = useState<boolean | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a form left open on one deck must not carry over to the next
  useEffect(() => {
    setBriefOpen(false);
    setPlanned(null);
  }, [slideId]);

  // The brief's header is saved before the first turn, so a plan counts only
  // once it has sections: a first turn that failed still offers the brief.
  // Checked again when a turn ends, which may have written the plan.
  useEffect(() => {
    if (!slideId || running) return;
    let live = true;
    void fetchBrief(slideId)
      .then((r) => live && setPlanned(r.sections.length > 0))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [slideId, running]);

  // The form must never cover a conversation in use: a turn on this deck, in
  // any chat, a message just sent, or a chat opened from history.
  const deckBusy = sessions.some((s) => s.slideId === slideId && s.status === 'running');
  const chatInUse = deckBusy || sending;
  useEffect(() => {
    if (chatInUse && slideId) choseChat.add(slideId);
  }, [chatInUse, slideId]);
  const formOpen =
    briefOpen || (planned === false && !chatInUse && slideId !== null && !choseChat.has(slideId));
  const showChat = () => {
    if (slideId) choseChat.add(slideId);
    setBriefOpen(false);
    redraw();
  };

  useEffect(() => {
    if (isNewDeck && connected && !formOpen) textareaRef.current?.focus();
  }, [isNewDeck, connected, formOpen]);

  // A request made while a turn runs waits for it to end, then joins the same
  // conversation.
  useEffect(() => {
    if (!request || loading || !connected || running) return;
    const req = consumeRequest();
    if (!req) return;
    setManage(false);
    void send(req.text);
  }, [request, loading, connected, running, send]);

  const onRespond = useCallback(
    async (itemId: string, payload: RespondPayload) => {
      if (!session) return;
      try {
        await respond(session.id, itemId, payload, contextRef.current);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
      }
    },
    [session],
  );

  const providerName = provider?.name ?? '';
  const onEdit = useCallback(
    async (itemId: string, text: string) => {
      if (!session) return;
      try {
        await sendMessage(session.id, text, contextRef.current, itemId);
      } catch (err) {
        toast.error(t.agent.toastSendFailed, {
          description: err instanceof Error ? err.message : undefined,
        });
      }
    },
    [session, t],
  );

  const planComments = context.pendingPlanComments ?? 0;
  const pendingComments = (context.pendingComments ?? 0) + planComments;

  const chips: ReactNode = context.slideId ? (
    <>
      <ContextChip icon={<Presentation />} title={context.slideId}>
        {context.slideTitle ?? context.slideId}
        {context.pageNumber ? ` · ${format(t.agent.contextPage, { n: context.pageNumber })}` : ''}
      </ContextChip>
      {context.selection && (
        <ContextChip icon={<MousePointer2 />} title={context.selection.text || undefined}>
          {`<${context.selection.tagName}>`} {t.agent.contextSelection}
        </ContextChip>
      )}
      {context.planPick && (
        <ContextChip icon={<Workflow />} title={pickLabel(context.planPick)}>
          {pickLabel(context.planPick)}
        </ContextChip>
      )}
      {review && !running && (
        <ContextChip
          tone="brand"
          icon={<Workflow />}
          title="Open the section flow to check the plan"
          onClick={review.onOpen}
        >
          Waiting for your review
        </ContextChip>
      )}
      {pendingComments > 0 && (
        <ContextChip
          tone="brand"
          icon={<MessageSquare />}
          title={t.agent.quickApplyHint}
          onClick={
            running
              ? undefined
              : () => context.slideId && send(applyCommentsPrompt(context.slideId, planComments))
          }
        >
          {format(plural(pendingComments, t.agent.pendingComments), { count: pendingComments })} ·{' '}
          {t.agent.applyComments}
        </ContextChip>
      )}
      {planned && !review && !running && !formOpen && (session?.items.length ?? 0) > 0 && (
        <ContextChip icon={<Telescope />} title={PATCH_HINT} onClick={() => setBriefOpen(true)}>
          Patch the plan
        </ContextChip>
      )}
    </>
  ) : null;

  return (
    <div
      data-agent-provider={provider?.id}
      className="relative flex h-full min-h-0 flex-col bg-sidebar"
    >
      {running && <span aria-hidden className="agent-progress z-10" />}
      <header className="relative z-10 flex h-9 shrink-0 items-center justify-between gap-1 bg-sidebar px-2">
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-full h-5 bg-gradient-to-b from-sidebar to-transparent"
        />
        <div className="flex min-w-0 items-center gap-0.5">
          {showConnect && connected ? (
            <Button size="xs" variant="ghost" onClick={() => setManage(false)}>
              {t.agent.backToChat}
            </Button>
          ) : view === 'history' ? (
            <Button size="xs" variant="ghost" onClick={() => setView('chat')}>
              <ChevronLeft className="size-3.5" />
              {t.agent.sessions}
            </Button>
          ) : formOpen && !loading && !showConnect ? (
            <Button size="xs" variant="ghost" onClick={showChat}>
              <ChevronLeft className="size-3.5" />
              Chat
            </Button>
          ) : (
            <h2 className="truncate px-2 text-[12.5px] font-medium">
              {session?.title || t.agent.title}
            </h2>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {connected && !showConnect && (
            <>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={t.agent.sessions}
                aria-pressed={view === 'history'}
                title={t.agent.sessions}
                className="aria-pressed:bg-muted aria-pressed:text-foreground"
                onClick={() => setView((v) => (v === 'history' ? 'chat' : 'history'))}
              >
                <History className="size-3.5" />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={t.agent.newSession}
                title={t.agent.newSession}
                onClick={() => {
                  setActiveSession(null);
                  setView('chat');
                  setDraft('');
                  queueMicrotask(() => textareaRef.current?.focus());
                }}
              >
                <Plus className="size-3.5" />
              </Button>
            </>
          )}
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t.agent.close}
            title={t.agent.close}
            onClick={onClose}
          >
            <X className="size-3.5" />
          </Button>
        </div>
      </header>

      {loading ? (
        <p className="px-4 py-5 text-[12px] text-muted-foreground">{t.agent.statusLoading}…</p>
      ) : showConnect ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ConnectView />
        </div>
      ) : view === 'history' ? (
        <HistoryView
          sessions={sessions}
          activeId={activeId}
          slideId={context.slideId ?? null}
          onSelect={(s) => {
            setView('chat');
            choseChat.add(s.slideId ?? context.slideId ?? '');
            setBriefOpen(false);
            const deck = s.slideId && s.slideId !== context.slideId ? s.slideId : null;
            if (deck && openSessionInHost(deck, s.id)) return;
            setActiveSession(s.id);
            if (deck) navigate(`/s/${deck}`);
          }}
          onDelete={async (id) => {
            try {
              await deleteSession(id);
            } catch (err) {
              toast.error(err instanceof Error ? err.message : String(err));
            }
          }}
        />
      ) : (
        <>
          {formOpen ? (
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
              {planned && slideId ? (
                <PatchForm
                  slideId={slideId}
                  providerId={provider?.id ?? null}
                  permissionMode={permissionMode}
                  onSubmit={submitPatch}
                  onCancel={showChat}
                />
              ) : (
                <BriefForm {...briefForm} onCancel={showChat} />
              )}
            </div>
          ) : session && session.items.length > 0 ? (
            <Transcript
              session={session}
              onRespond={onRespond}
              onEdit={onEdit}
              briefForm={briefForm}
            />
          ) : isNewDeck ? (
            <NewDeckState providerName={providerName} onBrief={() => setBriefOpen(true)} />
          ) : (
            <EmptyState
              pendingComments={pendingComments}
              hasSlide={Boolean(context.slideId)}
              onCreate={createDeck}
              onApply={() =>
                context.slideId && send(applyCommentsPrompt(context.slideId, planComments))
              }
              onTheme={() => send(CREATE_THEME_PROMPT, { fresh: true })}
              onEdit={() => textareaRef.current?.focus()}
              onBrief={() => setBriefOpen(true)}
              planned={planned === true}
            />
          )}
          {!formOpen && (
            <Composer
              value={draft}
              onChange={setDraft}
              onSend={() => send(draft)}
              onStop={() =>
                session &&
                stopSession(session.id).catch((err) => {
                  toast.error(err instanceof Error ? err.message : String(err));
                })
              }
              running={Boolean(running)}
              busy={sending}
              placeholder={
                isNewDeck
                  ? t.agent.newDeckPlaceholder
                  : format(t.agent.composerPlaceholder, { provider: providerName })
              }
              context={chips}
              controls={
                <>
                  <ModelMenu
                    status={status}
                    providerId={provider?.id ?? null}
                    model={model}
                    effort={effort}
                    modelChoices={modelChoices}
                    onManage={() => setManage(true)}
                  />
                  <PermissionMenu mode={permissionMode} providerId={provider?.id ?? null} />
                </>
              }
              textareaRef={textareaRef}
            />
          )}
        </>
      )}
    </div>
  );
}

function NewDeckState({ providerName, onBrief }: { providerName: string; onBrief: () => void }) {
  const t = useLocale();
  return (
    <div className="flex min-h-0 flex-1 flex-col justify-end overflow-y-auto px-4 py-5">
      <h2 className="font-heading text-[15px] font-semibold tracking-tight">
        {t.agent.newDeckTitle}
      </h2>
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
        {format(t.agent.newDeckHint, { provider: providerName })}
      </p>
      <div className="mt-4 flex flex-col gap-1.5">
        <StoryAction onClick={onBrief} />
      </div>
    </div>
  );
}

const PATCH_HINT =
  'Add a section or change slides, with new sources if needed; only those pages change.';

function StoryAction({ onClick, planned = false }: { onClick: () => void; planned?: boolean }) {
  return planned ? (
    <QuickAction icon={<Telescope />} label="Patch the plan" hint={PATCH_HINT} onClick={onClick} />
  ) : (
    <QuickAction
      icon={<Telescope />}
      label="Story deck from my results"
      hint="Fill a brief; the agent gathers assets from local or SSH sources and builds the deck."
      onClick={onClick}
    />
  );
}

function EmptyState({
  pendingComments,
  hasSlide,
  onCreate,
  onApply,
  onTheme,
  onEdit,
  onBrief,
  planned,
}: {
  planned: boolean;
  pendingComments: number;
  hasSlide: boolean;
  onCreate: () => void;
  onApply: () => void;
  onTheme: () => void;
  onEdit: () => void;
  onBrief: () => void;
}) {
  const t = useLocale();
  return (
    <div className="flex min-h-0 flex-1 flex-col justify-end overflow-y-auto px-4 py-5">
      <span className="eyebrow">{t.agent.title}</span>
      <h2 className="mt-1.5 font-heading text-[15px] font-semibold tracking-tight">
        {t.agent.emptyTitle}
      </h2>
      <p className="mt-1 text-[12.5px] text-muted-foreground">{t.agent.emptyHint}</p>
      <div className="mt-4 flex flex-col gap-1.5">
        {hasSlide && pendingComments > 0 && (
          <QuickAction
            icon={<MessageSquare />}
            label={`${t.agent.quickApply} · ${format(plural(pendingComments, t.agent.pendingComments), { count: pendingComments })}`}
            hint={t.agent.quickApplyHint}
            tone="brand"
            onClick={onApply}
          />
        )}
        {hasSlide && <StoryAction onClick={onBrief} planned={planned} />}
        {hasSlide && (
          <QuickAction
            icon={<Pencil />}
            label={t.agent.quickEdit}
            hint={t.agent.quickEditHint}
            onClick={onEdit}
          />
        )}
        <QuickAction
          icon={<Presentation />}
          label={t.agent.quickCreate}
          hint={t.agent.quickCreateHint}
          onClick={onCreate}
        />
        <QuickAction
          icon={<Palette />}
          label={t.agent.quickTheme}
          hint={t.agent.quickThemeHint}
          onClick={onTheme}
        />
      </div>
    </div>
  );
}

function QuickAction({
  icon,
  label,
  hint,
  tone = 'default',
  onClick,
}: {
  icon: ReactNode;
  label: string;
  hint: string;
  tone?: 'default' | 'brand';
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex items-start gap-2.5 rounded-[8px] border px-3 py-2.5 text-left outline-none transition-colors duration-100 focus-visible:ring-2 focus-visible:ring-ring/30',
        tone === 'brand'
          ? 'border-brand/40 bg-brand/[0.06] hover:bg-brand/[0.1]'
          : 'border-border bg-card hover:border-foreground/25 hover:bg-muted/40',
      )}
    >
      <span
        className={cn(
          'mt-0.5 grid size-5 shrink-0 place-items-center [&_svg]:size-3.5',
          tone === 'brand' ? 'text-brand' : 'text-muted-foreground',
        )}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-[12.5px] font-medium">{label}</span>
        <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{hint}</span>
      </span>
    </button>
  );
}
