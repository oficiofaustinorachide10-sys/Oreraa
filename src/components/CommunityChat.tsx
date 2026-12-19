import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  FileText,
  Flag,
  Lock,
  MessageCircle,
  Paperclip,
  Plus,
  Reply,
  Send,
  ShieldAlert,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { getSupabaseClient } from '../lib/supabase';
import {
  addGroupMemberSupabase,
  createChatGroupSupabase,
  loadChatGroupsSupabase,
  loadGroupMessagesAndMembersSupabase,
  reportChatMessageSupabase,
  sendGroupMessageSupabase,
  submitModerationAppealSupabase,
} from '../lib/supabaseService';
import type {
  ChatGroupItem,
  ChatGroupMemberItem,
  ChatMessageItem,
  ModerationCaseItem,
  SessionData,
} from '../types/orera';

interface CommunityChatProps {
  session: SessionData;
  initialGroupId?: number | null;
  onClearInitialGroup?: () => void;
}

export const CommunityChat: React.FC<CommunityChatProps> = ({
  session,
  initialGroupId = null,
  onClearInitialGroup,
}) => {
  const [groups, setGroups] = useState<ChatGroupItem[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<number | null>(initialGroupId);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [members, setMembers] = useState<ChatGroupMemberItem[]>([]);
  const [availableMembers, setAvailableMembers] = useState<
    Array<{ id: number; uid: string; displayName: string; role: string; avatarUrl: string | null }>
  >([]);
  const [moderationCases, setModerationCases] = useState<ModerationCaseItem[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  const [messageText, setMessageText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessageItem | null>(null);
  const [attachment, setAttachment] = useState<{
    url: string;
    name: string;
    type: 'image' | 'document';
  } | null>(null);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');

  const [showParticipantsModal, setShowParticipantsModal] = useState(false);
  const [reportingMsg, setReportingMsg] = useState<ChatMessageItem | null>(null);
  const [reportReason, setReportReason] = useState('');

  const [appealCaseId, setAppealCaseId] = useState<number | null>(null);
  const [appealText, setAppealText] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialGroupId) {
      setActiveGroupId(initialGroupId);
      onClearInitialGroup?.();
    }
  }, [initialGroupId, onClearInitialGroup]);

  const loadGroups = useCallback(async () => {
    const uid = session.user.uid;
    if (!uid) {
      setLoadingGroups(false);
      return;
    }
    try {
      const res = await loadChatGroupsSupabase(uid);
      if (res.ok && res.data) {
        const list = res.data.groups ?? [];
        setGroups(list);
        setModerationCases(res.data.moderationCases ?? []);
        setActiveGroupId((prev) => {
          if (initialGroupId && list.some((g) => g.id === initialGroupId)) return initialGroupId;
          if (prev && list.some((g) => g.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      } else if (res.error) {
        setFeedback({ ok: false, text: res.error });
      }
    } finally {
      setLoadingGroups(false);
    }
  }, [initialGroupId, session.user.uid]);

  const loadMessages = useCallback(async (groupId: number) => {
    setLoadingMsgs(true);
    try {
      const res = await loadGroupMessagesAndMembersSupabase(groupId);
      if (res.ok && res.data) {
        setMessages(res.data.messages ?? []);
        setMembers(res.data.members ?? []);
        setAvailableMembers(res.data.availableMembers ?? []);
      } else if (res.error) {
        setFeedback({ ok: false, text: res.error });
      }
    } finally {
      setLoadingMsgs(false);
    }
  }, []);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  useEffect(() => {
    if (!activeGroupId) return;
    void loadMessages(activeGroupId);

    const sb = getSupabaseClient();
    let channel: ReturnType<NonNullable<typeof sb>['channel']> | null = null;
    if (sb) {
      try {
        channel = sb
          .channel(`orera_chat_group_${activeGroupId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'chat_messages',
              filter: `group_id=eq.${activeGroupId}`,
            },
            () => {
              void loadMessages(activeGroupId);
            },
          )
          .subscribe();
      } catch (err) {
        console.warn('Realtime subscription warning (chat group):', err);
        channel = null;
      }
    }

    const interval = window.setInterval(() => {
      void loadMessages(activeGroupId);
    }, 15000);
    return () => {
      window.clearInterval(interval);
      if (sb && channel) {
        try {
          void sb.removeChannel(channel);
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, [activeGroupId, loadMessages]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setFeedback({ ok: false, text: 'Anexo demasiado grande. Máximo permitido: 3 MB.' });
      return;
    }
    const isImage = /^image\/(jpeg|jpg|png|webp)$/i.test(file.type);
    const isPdf = file.type === 'application/pdf';
    if (!isImage && !isPdf) {
      setFeedback({ ok: false, text: 'Permitidas apenas imagens (JPEG, PNG, WebP) ou documentos PDF.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachment({
          url: reader.result,
          name: file.name,
          type: isImage ? 'image' : 'document',
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroupId || (!messageText.trim() && !attachment)) return;
    setSending(true);
    setFeedback(null);
    try {
      const res = await sendGroupMessageSupabase({
        groupId: activeGroupId,
        senderName: session.user.displayName,
        senderAvatar: session.user.avatarUrl,
        senderRole: session.user.role,
        content: messageText.trim(),
        replyToId: replyTo?.id ?? null,
        attachmentUrl: attachment?.url ?? null,
        attachmentType: attachment?.type ?? null,
        attachmentName: attachment?.name ?? null,
      });
      if (!res.ok) {
        setFeedback({ ok: false, text: res.error || 'Não foi possível enviar a mensagem.' });
        return;
      }
      setMessageText('');
      setReplyTo(null);
      setAttachment(null);
      await loadMessages(activeGroupId);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    } finally {
      setSending(false);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newGroupName.trim().length < 3) return;
    const res = await createChatGroupSupabase(newGroupName.trim(), newGroupDesc.trim());
    if (res.ok && res.data) {
      setNewGroupName('');
      setNewGroupDesc('');
      setShowCreateGroup(false);
      await loadGroups();
      setActiveGroupId(res.data.id);
    } else {
      setFeedback({ ok: false, text: res.error || 'Erro ao criar grupo.' });
    }
  };

  const handleAddParticipant = async (targetUserId: number, groupRole: 'membro' | 'admin' = 'membro', explicitUid?: string) => {
    if (!activeGroupId) return;
    const targetUid =
      explicitUid || availableMembers.find((u) => u.id === targetUserId)?.uid;
    if (!targetUid) {
      setFeedback({ ok: false, text: 'Identificador de utilizador não encontrado.' });
      return;
    }
    const res = await addGroupMemberSupabase(activeGroupId, targetUid, groupRole);
    if (res.ok) {
      await loadMessages(activeGroupId);
      setFeedback({ ok: true, text: 'Participante actualizado no grupo.' });
    } else {
      setFeedback({ ok: false, text: res.error || 'Sem permissão para gerir participantes.' });
    }
  };

  const handleReportMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportingMsg || !reportReason.trim()) return;
    const res = await reportChatMessageSupabase(
      reportingMsg.id,
      reportingMsg.content,
      reportReason.trim(),
    );
    setReportingMsg(null);
    setReportReason('');
    setFeedback({
      ok: res.ok,
      text: res.ok ? 'Denúncia registada com sucesso.' : res.error || 'Erro ao registar denúncia.',
    });
    if (activeGroupId) await loadMessages(activeGroupId);
  };

  const handleSubmitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appealCaseId || !appealText.trim()) return;
    const res = await submitModerationAppealSupabase(appealCaseId, appealText.trim());
    setAppealCaseId(null);
    setAppealText('');
    setFeedback({
      ok: res.ok,
      text: res.ok ? 'Recurso enviado para análise.' : res.error || 'Erro ao enviar recurso.',
    });
    await loadGroups();
  };

  const activeGroup = groups.find((g) => g.id === activeGroupId) ?? null;
  const isRestricted =
    session.user.chatRestrictedUntil &&
    new Date(session.user.chatRestrictedUntil).getTime() > Date.now();
  const activeModerationWarnings = moderationCases.filter(
    (c) => c.aiStatus !== 'Resolvido' && c.aiStatus !== 'Normal',
  );
  const memberIds = new Set(members.map((m) => m.userId));

  return (
    <div className="space-y-4">
      {isRestricted && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3 text-xs text-amber-950">
          <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0" />
          <div>
            <p className="font-bold">
              Participação no chat temporariamente restrita até{' '}
              {new Date(session.user.chatRestrictedUntil!).toLocaleDateString('pt-PT')}.
            </p>
            <p className="mt-0.5">{session.user.chatSuspendedReason || 'Medida preventiva da moderação ORERA.'}</p>
          </div>
        </div>
      )}

      {activeModerationWarnings.length > 0 && (
        <div className="rounded-2xl border border-purple-200 bg-[#FAF7FF] p-4 space-y-2">
          {activeModerationWarnings.map((mc) => (
            <div key={mc.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <p className="font-bold text-[#2E1065] flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  Aviso de Moderação ({mc.aiStatus})
                </p>
                <p className="text-stone-600">{mc.humanDecision || mc.aiAnalysis}</p>
              </div>
              {!mc.appealText ? (
                <button
                  type="button"
                  onClick={() => setAppealCaseId(mc.id)}
                  className="rounded-full border border-[#5B21B6] px-3 py-1 font-bold text-[#5B21B6] hover:bg-purple-50"
                >
                  Apresentar Recurso
                </button>
              ) : (
                <span className="rounded-full bg-purple-100 px-3 py-1 font-semibold text-[#4C1D95]">
                  Recurso {mc.appealStatus || 'submetido'}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[270px_1fr] min-h-[540px]">
        {/* Private Groups List */}
        <aside className="rounded-2xl border border-purple-200/80 bg-[#FAF7FF] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-sm font-bold text-[#2E1065] flex items-center gap-1.5">
              <Lock className="h-4 w-4 text-[#5B21B6]" />
              <span>Grupos Privados</span>
            </h3>
            <button
              type="button"
              onClick={() => setShowCreateGroup(true)}
              className="inline-flex items-center gap-1 rounded-full bg-[#4C1D95] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#3B0764]"
            >
              <Plus className="h-3 w-3" /> Novo
            </button>
          </div>

          {loadingGroups ? (
            <p className="text-xs text-stone-500">A carregar grupos...</p>
          ) : groups.length === 0 ? (
            <p className="text-xs text-stone-500">Sem grupos disponíveis.</p>
          ) : (
            <div className="space-y-1.5 overflow-y-auto">
              {groups.map((g) => {
                const selected = g.id === activeGroupId;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setActiveGroupId(g.id)}
                    className={`w-full rounded-xl p-3 text-left transition-all border ${
                      selected
                        ? 'border-[#5B21B6] bg-white shadow-xs'
                        : 'border-transparent hover:bg-white/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-[#2E1065] truncate">{g.name}</span>
                      <span className="text-[10px] font-semibold text-[#5B21B6] shrink-0">
                        {g.memberCount ?? 0}
                      </span>
                    </div>
                    {g.lastMessage && (
                      <p className="mt-1 text-[11px] text-stone-500 truncate">{g.lastMessage}</p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Active Conversation */}
        <section className="rounded-2xl border border-purple-200/80 bg-white flex flex-col overflow-hidden">
          {activeGroup ? (
            <>
              <div className="border-b border-purple-100 bg-[#FAF7FF] px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-serif text-base font-bold text-[#2E1065] flex items-center gap-2">
                    <MessageCircle className="h-4 w-4 text-[#5B21B6]" />
                    <span>{activeGroup.name}</span>
                  </h4>
                  {activeGroup.description && (
                    <p className="text-[11px] text-stone-500">{activeGroup.description}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowParticipantsModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-3 py-1.5 text-xs font-bold text-[#4C1D95] hover:bg-purple-50"
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>{members.length} Participantes</span>
                </button>
              </div>

              <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[380px] bg-stone-50/40">
                {loadingMsgs && messages.length === 0 ? (
                  <p className="text-xs text-stone-500">A carregar mensagens...</p>
                ) : messages.length === 0 ? (
                  <div className="py-12 text-center text-xs text-stone-500">
                    Ainda não existem mensagens neste grupo. Inicie a conversa com respeito e sororidade.
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMine = m.senderId === session.user.id;
                    return (
                      <div
                        key={m.id}
                        className={`flex gap-2.5 ${isMine ? 'flex-row-reverse' : 'flex-row'}`}
                      >
                        <div className="h-8 w-8 rounded-full overflow-hidden border border-purple-200 bg-purple-100 flex items-center justify-center shrink-0">
                          {m.senderAvatar ? (
                            <img
                              src={m.senderAvatar}
                              alt={m.senderName}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <User className="h-4 w-4 text-[#5B21B6]" />
                          )}
                        </div>
                        <div
                          className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 text-xs shadow-2xs space-y-1 ${
                            isMine
                              ? 'bg-[#4C1D95] text-white'
                              : 'bg-white border border-purple-100 text-stone-800'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className={`font-bold text-[11px] ${isMine ? 'text-purple-200' : 'text-[#2E1065]'}`}>
                              {m.senderName}
                            </span>
                            <span className={`text-[10px] ${isMine ? 'text-purple-300' : 'text-stone-400'}`}>
                              {new Date(m.createdAt).toLocaleTimeString('pt-PT', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>

                          {m.replyToPreview && (
                            <div
                              className={`rounded-lg px-2.5 py-1 text-[11px] border-l-2 ${
                                isMine
                                  ? 'bg-white/10 border-purple-300 text-purple-100'
                                  : 'bg-[#FAF7FF] border-[#5B21B6] text-stone-600'
                              }`}
                            >
                              <span className="font-bold">{m.replyToPreview.senderName}: </span>
                              {m.replyToPreview.content}
                            </div>
                          )}

                          <p className="leading-relaxed whitespace-pre-line">{m.content}</p>

                          {m.attachmentUrl && m.attachmentType === 'image' && (
                            <img
                              src={m.attachmentUrl}
                              alt={m.attachmentName || 'Imagem partilhada'}
                              className="mt-1.5 max-h-48 rounded-xl object-cover border border-white/20"
                            />
                          )}
                          {m.attachmentUrl && m.attachmentType === 'document' && (
                            <a
                              href={m.attachmentUrl}
                              download={m.attachmentName || 'documento.pdf'}
                              className={`mt-1 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold underline ${
                                isMine ? 'bg-white/15 text-white' : 'bg-purple-50 text-[#4C1D95]'
                              }`}
                            >
                              <FileText className="h-3.5 w-3.5" />
                              {m.attachmentName || 'Documento anexo'}
                            </a>
                          )}

                          <div className="flex items-center gap-3 pt-1">
                            <button
                              type="button"
                              onClick={() => setReplyTo(m)}
                              className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                                isMine ? 'text-purple-200 hover:text-white' : 'text-stone-400 hover:text-[#5B21B6]'
                              }`}
                            >
                              <Reply className="h-3 w-3" /> Responder
                            </button>
                            {!isMine && (
                              <button
                                type="button"
                                onClick={() => setReportingMsg(m)}
                                className="inline-flex items-center gap-1 text-[10px] font-semibold text-stone-400 hover:text-red-600"
                              >
                                <Flag className="h-3 w-3" /> Denunciar
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              <form onSubmit={handleSendMessage} className="border-t border-purple-100 p-3.5 space-y-2 bg-white">
                {replyTo && (
                  <div className="flex items-center justify-between rounded-xl bg-[#FAF7FF] px-3 py-1.5 text-xs text-[#2E1065]">
                    <span className="truncate">
                      A responder a <strong>{replyTo.senderName}</strong>: {replyTo.content.slice(0, 70)}
                    </span>
                    <button type="button" onClick={() => setReplyTo(null)} className="text-stone-400 hover:text-stone-700">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                {attachment && (
                  <div className="flex items-center justify-between rounded-xl bg-purple-50 px-3 py-1.5 text-xs text-[#4C1D95]">
                    <span className="truncate font-semibold">Anexo pronto: {attachment.name}</span>
                    <button type="button" onClick={() => setAttachment(null)} className="text-stone-500 hover:text-red-600">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <label className="cursor-pointer rounded-full border border-purple-200 p-2.5 text-[#5B21B6] hover:bg-purple-50" title="Anexar imagem ou PDF">
                    <Paperclip className="h-4 w-4" />
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      onChange={handleFileChange}
                      disabled={Boolean(isRestricted)}
                    />
                  </label>
                  <input
                    type="text"
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    disabled={Boolean(isRestricted) || sending}
                    placeholder={
                      isRestricted
                        ? 'Envio temporariamente restrito'
                        : 'Escreva a sua mensagem no grupo privado...'
                    }
                    className="flex-1 rounded-full border border-purple-200 px-4 py-2 text-xs sm:text-sm focus:border-[#5B21B6] focus:outline-none disabled:bg-stone-100"
                  />
                  <button
                    type="submit"
                    disabled={Boolean(isRestricted) || sending || (!messageText.trim() && !attachment)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-4 py-2 text-xs font-bold text-white hover:from-[#4C1D95] hover:to-[#3B0764] disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Enviar</span>
                  </button>
                </div>
              </form>
            </>
          ) : (
            <div className="p-10 text-center text-xs text-stone-500">
              Seleccione um grupo privado para iniciar ou acompanhar conversas.
            </div>
          )}
        </section>
      </div>

      {/* Modal: Criar Grupo */}
      {showCreateGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E103C]/65 p-4">
          <form onSubmit={handleCreateGroup} className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h4 className="font-serif text-lg font-bold text-[#2E1065]">Criar Grupo Privado</h4>
              <button type="button" onClick={() => setShowCreateGroup(false)}>
                <X className="h-4 w-4 text-stone-500" />
              </button>
            </div>
            <input
              type="text"
              required
              minLength={3}
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="Nome do grupo (ex: Núcleo Jovem Maputo)"
              className="w-full rounded-xl border border-purple-200 px-3.5 py-2 text-sm"
            />
            <textarea
              rows={2}
              value={newGroupDesc}
              onChange={(e) => setNewGroupDesc(e.target.value)}
              placeholder="Descrição e finalidade do grupo..."
              className="w-full rounded-xl border border-purple-200 px-3.5 py-2 text-sm"
            />
            <button type="submit" className="w-full rounded-full bg-[#4C1D95] py-2.5 text-xs font-bold text-white">
              Criar Grupo Privado
            </button>
          </form>
        </div>
      )}

      {/* Modal: Participantes */}
      {showParticipantsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E103C]/65 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h4 className="font-serif text-lg font-bold text-[#2E1065]">Participantes do Grupo</h4>
              <button type="button" onClick={() => setShowParticipantsModal(false)}>
                <X className="h-4 w-4 text-stone-500" />
              </button>
            </div>
            <div className="space-y-2">
              {members.map((m) => (
                <div key={m.id} className="flex items-center justify-between rounded-xl border border-purple-100 p-2.5 text-xs">
                  <div>
                    <p className="font-bold text-[#2E1065]">{m.displayName}</p>
                    <p className="text-stone-500">{m.groupRole === 'admin' ? 'Administrador do grupo' : 'Participante'}</p>
                  </div>
                  {m.groupRole !== 'admin' && (
                    <button
                      type="button"
                      onClick={() => void handleAddParticipant(m.userId, 'admin')}
                      className="rounded-full border border-purple-200 px-2.5 py-1 text-[11px] font-bold text-[#5B21B6]"
                    >
                      Promover Admin
                    </button>
                  )}
                </div>
              ))}
            </div>
            {availableMembers.some((u) => !memberIds.has(u.id)) && (
              <div className="pt-2 border-t border-purple-100 space-y-2">
                <p className="text-xs font-bold text-[#2E1065]">Adicionar Membro Aprovado</p>
                {availableMembers
                  .filter((u) => !memberIds.has(u.id))
                  .map((u) => (
                    <div key={u.id} className="flex items-center justify-between rounded-xl bg-[#FAF7FF] p-2.5 text-xs">
                      <span className="font-semibold text-[#2E1065]">{u.displayName}</span>
                      <button
                        type="button"
                        onClick={() => void handleAddParticipant(u.id, 'membro', u.uid)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#4C1D95] px-3 py-1 text-[11px] font-bold text-white"
                      >
                        <UserPlus className="h-3 w-3" /> Adicionar
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Denunciar Mensagem */}
      {reportingMsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E103C]/65 p-4">
          <form onSubmit={handleReportMessage} className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h4 className="font-serif text-lg font-bold text-[#2E1065]">Denunciar Mensagem</h4>
              <button type="button" onClick={() => setReportingMsg(null)}>
                <X className="h-4 w-4 text-stone-500" />
              </button>
            </div>
            <p className="rounded-xl bg-stone-50 p-3 text-xs text-stone-600 italic">
              "{reportingMsg.content}"
            </p>
            <textarea
              rows={3}
              required
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Descreva o motivo da denúncia..."
              className="w-full rounded-xl border border-purple-200 px-3.5 py-2 text-sm"
            />
            <button type="submit" className="w-full rounded-full bg-red-700 py-2.5 text-xs font-bold text-white hover:bg-red-800">
              Submeter Denúncia para Análise
            </button>
          </form>
        </div>
      )}

      {/* Modal: Recurso de Moderação */}
      {appealCaseId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E103C]/65 p-4">
          <form onSubmit={handleSubmitAppeal} className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h4 className="font-serif text-lg font-bold text-[#2E1065]">Apresentar Recurso</h4>
              <button type="button" onClick={() => setAppealCaseId(null)}>
                <X className="h-4 w-4 text-stone-500" />
              </button>
            </div>
            <textarea
              rows={4}
              required
              minLength={5}
              value={appealText}
              onChange={(e) => setAppealText(e.target.value)}
              placeholder="Explique o contexto ou apresente o seu esclarecimento ao administrador..."
              className="w-full rounded-xl border border-purple-200 px-3.5 py-2 text-sm"
            />
            <button type="submit" className="w-full rounded-full bg-[#4C1D95] py-2.5 text-xs font-bold text-white">
              Enviar Recurso
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
