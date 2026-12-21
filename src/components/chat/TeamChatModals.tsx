import React, { useState, useMemo } from 'react';
import {
  X,
  Users,
  Check,
  Search,
  Lock,
  UserPlus,
  UserMinus,
  Trash2,
  Edit3,
  CheckCheck,
  Download,
  LogOut,
  Save
} from 'lucide-react';
import { ChatChannel, ChatMessage, TeamMember } from '../../types/crm';
import { canUserManageGroup, isSameUserId, getMessageReceiptState } from '../../utils/chatSecurity';
import { downloadChatAttachment } from '../../utils/chatFiles';

const GROUP_ICONS = ['👥', '🚀', '💼', '🎯', '💻', '🎨', '📢', '🔥', '📊', '⭐', '🧩', '🏢'];
const SELF_ICONS = ['📝', '📌', '💡', '🔖', '📂', '🔐', '✅', '🧠', '🎯', '⭐'];

interface CreateGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  team: TeamMember[];
  currentUser: TeamMember | null;
  onSubmit: (payload: { name: string; description: string; icon: string; memberIds: string[] }) => Promise<void>;
}

export const CreateGroupModal: React.FC<CreateGroupModalProps> = ({
  isOpen,
  onClose,
  team,
  currentUser,
  onSubmit
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('👥');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const availableMembers = useMemo(() => {
    return team
      .filter(m => !currentUser || !isSameUserId(m.id, currentUser.id))
      .filter(m => {
        if (!memberSearch.trim()) return true;
        const q = memberSearch.toLowerCase();
        return (
          m.name.toLowerCase().includes(q) ||
          (m.role || '').toLowerCase().includes(q) ||
          (m.department || '').toLowerCase().includes(q)
        );
      });
  }, [team, currentUser, memberSearch]);

  if (!isOpen) return null;

  const toggleMember = (id: string) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const selectAll = () => {
    const allIds = availableMembers.map(m => m.id);
    setSelectedIds(prev => (prev.length === allIds.length ? [] : allIds));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        icon,
        memberIds: selectedIds
      });
      setName('');
      setDescription('');
      setIcon('👥');
      setSelectedIds([]);
      setMemberSearch('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50" dir="rtl">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-slate-200 overflow-hidden flex flex-col max-h-[90dvh]">
        <div className="px-5 py-3.5 bg-[#075e54] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-white/15 rounded-xl">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm">إنشاء جروب جديد للفريق</h3>
              <p className="text-[11px] text-emerald-100">أضف أعضاء الفريق وتواصلوا معاً وتبادلوا الملفات</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 hover:bg-white/15 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">اسم الجروب *</label>
            <input
              type="text"
              required
              autoFocus
              placeholder="مثال: فريق السيو، حملات العملاء، مشاريع الويب"
              value={name}
              onChange={e => setName(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">وصف مختصر (اختياري)</label>
            <input
              type="text"
              placeholder="الهدف من المجموعة..."
              value={description}
              onChange={e => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">أيقونة الجروب</label>
            <div className="flex items-center gap-1.5 flex-wrap">
              {GROUP_ICONS.map(emoji => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setIcon(emoji)}
                  className={`w-9 h-9 rounded-xl border text-base flex items-center justify-center cursor-pointer transition-transform ${
                    icon === emoji
                      ? 'border-emerald-500 bg-emerald-50 scale-110 shadow-xs'
                      : 'border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700">
                اختر أعضاء الجروب ({selectedIds.length} محدد)
              </label>
              <button
                type="button"
                onClick={selectAll}
                className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
              >
                {selectedIds.length === availableMembers.length && availableMembers.length > 0
                  ? 'إلغاء تحديد الكل'
                  : 'تحديد الكل'}
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-2.5" />
              <input
                type="text"
                placeholder="ابحث باسم الموظف أو القسم..."
                value={memberSearch}
                onChange={e => setMemberSearch(e.target.value)}
                className="w-full pr-8 pl-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
              />
            </div>

            <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white">
              {availableMembers.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">لا يوجد أعضاء مطابقون للبحث</div>
              ) : (
                availableMembers.map(member => {
                  const isSelected = selectedIds.includes(member.id);
                  return (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => toggleMember(member.id)}
                      className={`w-full flex items-center justify-between p-2.5 text-right cursor-pointer transition-colors ${
                        isSelected ? 'bg-emerald-50/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={member.avatar}
                          alt={member.name}
                          className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800 truncate">{member.name}</div>
                          <div className="text-[10px] text-slate-500 truncate">{member.role || member.department}</div>
                        </div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={!name.trim() || submitting}
              className="px-5 py-2 text-xs font-bold bg-[#00a884] hover:bg-[#008f70] disabled:opacity-50 text-white rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              {submitting ? 'جاري الإنشاء...' : `إنشاء الجروب (${selectedIds.length + 1} أعضاء)`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface CreateSelfChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: { name: string; description: string; icon: string }) => Promise<void>;
}

export const CreateSelfChatModal: React.FC<CreateSelfChatModalProps> = ({
  isOpen,
  onClose,
  onSubmit
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('📝');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit({ name: name.trim(), description: description.trim(), icon });
      setName('');
      setDescription('');
      setIcon('📝');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50" dir="rtl">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 bg-teal-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-white/15 rounded-xl">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm">إضافة شات خاص لي (Me)</h3>
              <p className="text-[11px] text-teal-100">لا يراه أي شخص آخر ولا حتى الأدمن</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 hover:bg-white/15 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">اسم الشات الخاص *</label>
            <input
              type="text"
              required
              autoFocus
              placeholder="مثال: روابط مهمة، أفكار، مسودات، ملفاتي"
              value={name}
              onChange={e => setName(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-teal-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">وصف (اختياري)</label>
            <input
              type="text"
              placeholder="ملاحظاتك الخاصة..."
              value={description}
              onChange={e => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-teal-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">أيقونة</label>
            <div className="flex items-center gap-1.5 flex-wrap">
              {SELF_ICONS.map(emoji => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setIcon(emoji)}
                  className={`w-9 h-9 rounded-xl border text-base flex items-center justify-center cursor-pointer transition-transform ${
                    icon === emoji
                      ? 'border-teal-500 bg-teal-50 scale-110 shadow-xs'
                      : 'border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={!name.trim() || submitting}
              className="px-5 py-2 text-xs font-bold bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white rounded-xl cursor-pointer"
            >
              {submitting ? 'جاري الإنشاء...' : 'إنشاء الشات الخاص'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface GroupInfoModalProps {
  channel: ChatChannel | null;
  onClose: () => void;
  team: TeamMember[];
  currentUser: TeamMember | null;
  onUpdate: (channelId: string, updates: Partial<ChatChannel>) => Promise<void>;
  onAddMembers: (channelId: string, memberIds: string[]) => Promise<void>;
  onRemoveMember: (channelId: string, memberId: string) => Promise<void>;
  onDelete: (channelId: string) => Promise<void>;
}

export const GroupInfoModal: React.FC<GroupInfoModalProps> = ({
  channel,
  onClose,
  team,
  currentUser,
  onUpdate,
  onAddMembers,
  onRemoveMember,
  onDelete
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(channel?.name || '');
  const [editDesc, setEditDesc] = useState(channel?.description || '');
  const [editIcon, setEditIcon] = useState(channel?.icon || '👥');
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [selectedToAdd, setSelectedToAdd] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!channel) return null;

  const canManage = canUserManageGroup(channel, currentUser);
  const isSelf = Boolean(channel.isSelfChat);
  const memberIds = channel.memberIds || [];
  const membersInGroup = memberIds.map(id => {
    const found = team.find(t => isSameUserId(t.id, id));
    return found || ({ id, name: id, role: 'عضو', avatar: '' } as TeamMember);
  });
  const nonMembers = team.filter(m => !memberIds.some(id => isSameUserId(id, m.id)));

  const handleSaveEdit = async () => {
    if (!editName.trim()) return;
    await onUpdate(channel.id, {
      name: editName.trim(),
      description: editDesc.trim(),
      icon: editIcon
    });
    setIsEditing(false);
  };

  const handleAddSelected = async () => {
    if (selectedToAdd.length === 0) return;
    await onAddMembers(channel.id, selectedToAdd);
    setSelectedToAdd([]);
    setShowAddMembers(false);
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50" dir="rtl">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden flex flex-col max-h-[90dvh]">
        <div className="px-5 py-3.5 bg-[#075e54] text-white flex items-center justify-between shrink-0">
          <h3 className="font-bold text-sm">{isSelf ? 'إعدادات الشات الخاص (Me)' : 'معلومات الجروب والأعضاء'}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 hover:bg-white/15 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Group Header Card */}
          {!isEditing ? (
            <div className="flex items-start justify-between gap-3 bg-slate-50 border border-slate-200 rounded-2xl p-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-12 h-12 rounded-2xl bg-emerald-100 text-2xl flex items-center justify-center shrink-0">
                  {channel.icon || (isSelf ? '📝' : '👥')}
                </span>
                <div className="min-w-0">
                  <div className="font-black text-slate-900 text-sm truncate">{channel.name}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{channel.description}</div>
                  {!isSelf && (
                    <div className="text-[11px] font-bold text-emerald-700 mt-1">
                      {membersInGroup.length} أعضاء في المجموعة
                    </div>
                  )}
                </div>
              </div>
              {canManage && (
                <button
                  type="button"
                  onClick={() => {
                    setEditName(channel.name);
                    setEditDesc(channel.description);
                    setEditIcon(channel.icon || '👥');
                    setIsEditing(true);
                  }}
                  aria-label="تعديل بيانات المجموعة"
                  className="p-2 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-xl cursor-pointer shrink-0"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3 bg-slate-50 border border-emerald-200 rounded-2xl p-3.5">
              <input
                type="text"
                value={editName}
                onChange={e => setEditName(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg outline-none focus:border-emerald-500"
              />
              <input
                type="text"
                value={editDesc}
                onChange={e => setEditDesc(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg outline-none focus:border-emerald-500"
              />
              <div className="flex items-center gap-1 flex-wrap">
                {(isSelf ? SELF_ICONS : GROUP_ICONS).map(em => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setEditIcon(em)}
                    className={`w-8 h-8 rounded-lg border text-sm cursor-pointer ${
                      editIcon === em ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200 bg-white'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="px-3 py-1 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="px-3 py-1 text-xs font-bold bg-emerald-600 text-white rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>حفظ</span>
                </button>
              </div>
            </div>
          )}

          {/* Members List (only for groups) */}
          {!isSelf && channel.isGroup && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black text-slate-700">الأعضاء ({membersInGroup.length})</h4>
                {canManage && nonMembers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAddMembers(!showAddMembers)}
                    className="text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>إضافة أعضاء</span>
                  </button>
                )}
              </div>

              {showAddMembers && (
                <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-2">
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {nonMembers.map(m => {
                      const picked = selectedToAdd.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            setSelectedToAdd(prev =>
                              picked ? prev.filter(id => id !== m.id) : [...prev, m.id]
                            )
                          }
                          className={`w-full flex items-center justify-between p-1.5 rounded-lg text-xs cursor-pointer ${
                            picked ? 'bg-emerald-100 font-bold' : 'hover:bg-white'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <img src={m.avatar} alt={m.name} className="w-6 h-6 rounded-full object-cover" />
                            <span>{m.name}</span>
                          </div>
                          {picked && <Check className="w-4 h-4 text-emerald-700" />}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={handleAddSelected}
                    disabled={selectedToAdd.length === 0}
                    className="w-full py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg cursor-pointer"
                  >
                    إضافة المحددين ({selectedToAdd.length})
                  </button>
                </div>
              )}

              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {membersInGroup.map(m => {
                  const isGroupAdmin =
                    (channel.createdById && isSameUserId(channel.createdById, m.id)) ||
                    (channel.adminIds || []).some(a => isSameUserId(a, m.id));
                  const isCurrent = currentUser && isSameUserId(m.id, currentUser.id);
                  return (
                    <div key={m.id} className="flex items-center justify-between p-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {m.avatar ? (
                          <img src={m.avatar} alt={m.name} className="w-8 h-8 rounded-full object-cover border border-slate-200" />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center text-xs font-bold text-slate-600">
                            {m.name.charAt(0)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800 truncate flex items-center gap-1.5">
                            <span>{m.name}{isCurrent ? ' (أنت)' : ''}</span>
                            {isGroupAdmin && (
                              <span className="text-[9px] bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded font-bold">
                                مشرف
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">{m.role}</div>
                        </div>
                      </div>
                      {canManage && !isCurrent && (
                        <button
                          type="button"
                          onClick={() => onRemoveMember(channel.id, m.id)}
                          aria-label={`إزالة ${m.name}`}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                          title="إزالة من المجموعة"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Actions: Leave or Delete */}
          <div className="pt-2 space-y-2 border-t border-slate-100">
            {!isSelf && channel.isGroup && currentUser && (
              <button
                type="button"
                onClick={async () => {
                  await onRemoveMember(channel.id, currentUser.id);
                  onClose();
                }}
                className="w-full py-2 px-3 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>مغادرة المجموعة</span>
              </button>
            )}

            {canManage && (channel.isGroup || isSelf) && (
              !confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="w-full py-2 px-3 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isSelf ? 'حذف الشات الخاص' : 'حذف المجموعة بالكامل'}</span>
                </button>
              ) : (
                <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl space-y-2 text-center">
                  <p className="text-xs font-bold text-rose-800">هل أنت متأكد؟ سيتم حذف جميع الرسائل داخلها.</p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-1 bg-white border border-slate-300 text-slate-700 rounded-lg text-xs font-bold cursor-pointer"
                    >
                      إلغاء
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onDelete(channel.id);
                        onClose();
                      }}
                      className="px-3 py-1 bg-rose-600 text-white rounded-lg text-xs font-bold cursor-pointer"
                    >
                      نعم، احذف
                    </button>
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface MessageInfoModalProps {
  message: ChatMessage | null;
  channel?: ChatChannel | null;
  team: TeamMember[];
  onClose: () => void;
}

export const MessageInfoModal: React.FC<MessageInfoModalProps> = ({
  message,
  channel,
  team,
  onClose
}) => {
  if (!message) return null;

  const receipt = getMessageReceiptState(message, team, channel);
  const readAtTime = (id: string) => {
    const iso = message.readByDetails?.[id] || (receipt.readByOtherIds.length === 1 ? message.readAt : undefined);
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleString('ar-EG', {
        hour: '2-digit',
        minute: '2-digit',
        day: 'numeric',
        month: 'short'
      });
    } catch {
      return '';
    }
  };

  // Who hasn't read yet
  const targetPool = message.channelId
    ? (channel?.isGroup && Array.isArray(channel.memberIds)
        ? team.filter(m => channel.memberIds!.some(id => isSameUserId(id, m.id)))
        : team)
    : team.filter(m => isSameUserId(m.id, message.recipientId));

  const unreadMembers = targetPool.filter(
    m =>
      !isSameUserId(m.id, message.senderId) &&
      !receipt.readByOtherIds.some(r => isSameUserId(r, m.id))
  );

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50" dir="rtl">
      <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 bg-[#075e54] text-white flex items-center justify-between">
          <h3 className="font-bold text-sm">معلومات الرسالة</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1 hover:bg-white/15 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 max-h-[75dvh] overflow-y-auto">
          <div className="bg-[#d9fdd3] border border-emerald-200 rounded-xl p-3 text-xs text-slate-900">
            <div className="whitespace-pre-wrap break-words">{message.text || '📎 مرفق'}</div>
          </div>

          {/* Read By Section */}
          <div>
            <div className="flex items-center gap-1.5 text-xs font-black text-sky-600 mb-2">
              <CheckCheck className="w-4 h-4 text-[#0ea5e9]" />
              <span>شوهدت بواسطة ({receipt.readByOtherIds.length})</span>
            </div>
            {receipt.readByOtherIds.length === 0 ? (
              <div className="text-[11px] text-slate-400 bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
                لم يقرأ أحد الرسالة بعد (علامة صح واحدة ✓)
              </div>
            ) : (
              <div className="space-y-1.5">
                {receipt.readByOtherIds.map(id => {
                  const member = team.find(t => isSameUserId(t.id, id));
                  const tLabel = readAtTime(id);
                  return (
                    <div key={id} className="flex items-center justify-between p-2 rounded-xl bg-sky-50/60 border border-sky-100">
                      <div className="flex items-center gap-2 min-w-0">
                        {member?.avatar ? (
                          <img src={member.avatar} alt={member.name} className="w-7 h-7 rounded-full object-cover" />
                        ) : (
                          <div className="w-7 h-7 rounded-full bg-sky-200 text-sky-800 flex items-center justify-center text-xs font-bold">
                            {(member?.name || id).charAt(0)}
                          </div>
                        )}
                        <span className="text-xs font-bold text-slate-800 truncate">{member?.name || id}</span>
                      </div>
                      {tLabel && <span className="text-[10px] text-slate-500 shrink-0">{tLabel}</span>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Remaining / Unread Section */}
          {unreadMembers.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 text-xs font-black text-slate-500 mb-2">
                <Check className="w-4 h-4 text-slate-400" />
                <span>لم تُقرأ بعد ({unreadMembers.length})</span>
              </div>
              <div className="space-y-1">
                {unreadMembers.map(member => (
                  <div key={member.id} className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-100">
                    <img src={member.avatar} alt={member.name} className="w-6 h-6 rounded-full object-cover" />
                    <span className="text-xs text-slate-600 truncate">{member.name}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface ImageLightboxModalProps {
  attachment: { url: string; name: string; size?: string } | null;
  onClose: () => void;
}

export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({ attachment, onClose }) => {
  if (!attachment) return null;

  return (
    <div
      className="fixed inset-0 bg-slate-950/90 backdrop-blur-xs z-[100] flex flex-col items-center justify-center p-4"
      onClick={onClose}
      dir="rtl"
    >
      <div className="w-full max-w-4xl flex items-center justify-between text-white mb-3 px-2" onClick={e => e.stopPropagation()}>
        <div className="min-w-0">
          <div className="text-sm font-bold truncate">{attachment.name}</div>
          {attachment.size && <div className="text-[11px] text-slate-300">{attachment.size}</div>}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              downloadChatAttachment({
                id: 'dl',
                name: attachment.name,
                size: attachment.size || '',
                type: 'image',
                url: attachment.url
              })
            }
            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>تحميل</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق المعاينة"
            className="p-2 bg-white/10 hover:bg-white/20 text-white rounded-xl cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <img
        src={attachment.url}
        alt={attachment.name}
        className="max-h-[82dvh] max-w-full rounded-xl shadow-2xl object-contain"
        onClick={e => e.stopPropagation()}
      />
    </div>
  );
};
