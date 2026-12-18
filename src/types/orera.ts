export type AppRole =
  | 'visitante'
  | 'membro'
  | 'voluntario'
  | 'coordenador'
  | 'parceiro'
  | 'editor'
  | 'administrador'
  | 'superadministrador';

export interface SupportConfig {
  title: string;
  subtitle: string;
  institutionalText: string;
  materialText: string;
  technicalText: string;
  volunteerEnabled: boolean;
  volunteerText: string;
  contactNote: string;
}

export interface OrganizationSettings {
  id: number;
  key: string;
  name: string;
  acronym: string;
  tagline: string;
  history: string;
  whoWeAre: string;
  mission: string;
  vision: string;
  valuesText: string;
  objectives: string;
  orgStructure: string;
  leadershipJson: Array<{ name: string; role: string; bio: string; isDemo?: boolean }>;
  email: string;
  phone: string;
  emergencyPhone: string;
  address: string;
  socialLinksJson: {
    facebook?: string;
    instagram?: string;
    linkedin?: string;
  };
  supportConfigJson?: SupportConfig | null;
  footerNote: string;
}

export type PublicationEntityType = 'news' | 'project' | 'event';

export interface PublicationSummary {
  averageStars: number;
  ratingsCount: number;
  totalStars: number;
  likesCount: number;
  userLiked: boolean;
  viewsCount: number;
  commentsCount: number;
  userRating?: number | null;
}

export interface PublicationComment {
  id: number;
  entityType: PublicationEntityType;
  entityId: number;
  userId: number | string;
  authorName: string;
  authorAvatar: string | null;
  authorRole?: string;
  authorProvince?: string | null;
  content: string;
  status?: string;
  editedAt?: string | null;
  editHistoryJson?: Array<{ content: string; editedAt: string }> | null;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  type: string;
  targetType?: string | null;
  targetId?: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface ProjectItem {
  id: number;
  title: string;
  slug: string;
  category: string;
  description: string;
  objectives: string;
  location: string;
  targetAudience: string;
  responsibleName: string;
  teamSummary: string | null;
  budget: string | null;
  status: string;
  startDate: string;
  endDate: string | null;
  indicators: string | null;
  results: string | null;
  imageUrl: string | null;
  partnerId: number | null;
  isDemo: boolean;
  createdAt?: string;
  engagement?: PublicationSummary;
}

export interface ActivityItem {
  id: number;
  projectId: number | null;
  title: string;
  description: string;
  activityDate: string;
  location: string;
  participantsCount: number;
  status: string;
  isDemo: boolean;
  createdAt?: string;
}

export interface NewsItem {
  id: number;
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  content: string;
  coverImage: string | null;
  authorName: string;
  publishedAt: string;
  status: string;
  isDemo: boolean;
  createdAt?: string;
  engagement?: PublicationSummary;
}

export interface EventItem {
  id: number;
  title: string;
  description: string;
  category: string;
  eventDate: string;
  eventTime: string;
  location: string;
  maxParticipants: number | null;
  status: string;
  imageUrl: string | null;
  registeredCount?: number;
  isDemo: boolean;
  createdAt?: string;
  engagement?: PublicationSummary;
}

export interface PartnerItem {
  id: number;
  organizationName: string;
  sector: string;
  description: string;
  logoUrl: string | null;
  website: string | null;
  contactEmail?: string;
  contactPhone?: string | null;
  status: string;
  isDemo: boolean;
}

export interface SupportingCompany {
  id: number;
  name: string;
  logoUrl: string | null;
  description: string;
  website: string | null;
  supportType: string;
  isActive: boolean;
  createdAt?: string;
}

export interface ResponsibleEntity {
  id: number;
  photoUrl: string | null;
  fullName: string;
  roleTitle: string;
  biography: string;
  responsibilityArea: string;
  displayOrder: number;
  isActive: boolean;
  createdAt?: string;
}

export interface ContentRevisionItem {
  id: number;
  entityType: string;
  entityId: string;
  action: string;
  summary: string;
  snapshotJson: Record<string, unknown> | null;
  actorEmail: string;
  actorRole: string;
  createdAt: string;
}

export interface ChatGroupItem {
  id: number;
  name: string;
  description: string;
  isPrivate: boolean;
  createdBy: number | null;
  memberCount?: number;
  lastMessage?: string | null;
  lastMessageAt?: string | null;
  unreadCount?: number;
  createdAt: string;
}

export interface ChatGroupMemberItem {
  id: number;
  groupId: number;
  userId: number;
  groupRole: string;
  displayName: string;
  avatarUrl: string | null;
  role: string;
  joinedAt: string;
}

export interface ChatMessageItem {
  id: number;
  groupId: number;
  senderId: number;
  senderName: string;
  senderAvatar: string | null;
  senderRole: string;
  replyToId: number | null;
  replyToPreview?: { senderName: string; content: string } | null;
  content: string;
  attachmentUrl: string | null;
  attachmentType: string | null;
  attachmentName: string | null;
  moderationStatus: string;
  moderationReason: string | null;
  isHidden: boolean;
  createdAt: string;
}

export interface ModerationCaseItem {
  id: number;
  targetUserId: number;
  targetUserName?: string;
  targetUserEmail?: string;
  messageId: number | null;
  messageContent?: string | null;
  commentId: number | null;
  aiStatus: string;
  aiRiskScore: number;
  aiAnalysis: string;
  humanDecision: string | null;
  actionTaken: string | null;
  appealText: string | null;
  appealStatus: string | null;
  reviewedBy: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmailLogItem {
  id: number;
  userId: number | null;
  recipientEmail: string;
  template: string;
  subject: string;
  status: string;
  provider: string;
  errorMessage: string | null;
  sentAt: string | null;
  createdAt: string;
}

export interface AiAuditLogItem {
  id: number;
  actorEmail: string;
  mode: string;
  prompt: string;
  responseSummary: string;
  justification: string | null;
  createdAt: string;
}

export interface GalleryItem {
  id: number;
  title: string;
  album: string;
  category: string;
  mediaType: string;
  mediaUrl: string;
  caption: string;
  hasConsent: boolean;
  isDemo: boolean;
  createdAt?: string;
}

export interface HeroSlideItem {
  id: number;
  image: string;
  alt: string;
  caption?: string;
  mediaType?: string;
  isActive?: boolean;
  storagePath?: string;
  createdAt?: string;
}

export interface PublicUserProfile {
  id: number;
  displayName: string;
  avatarUrl: string | null;
  role: AppRole;
  province: string | null;
  bio: string | null;
  followersCount: number;
  followingCount: number;
  isFollowing: boolean;
  createdAt: string;
}

export interface DocumentItem {
  id: number;
  title: string;
  category: string;
  description: string;
  visibility: string;
  fileUrl: string | null;
  contentSummary: string | null;
  isDemo: boolean;
}

export interface AnnouncementItem {
  id: number;
  title: string;
  content: string;
  audience: string;
  priority: string;
  createdAt: string;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  phone: string | null;
  province: string | null;
  district: string | null;
  bio: string | null;
  role: AppRole;
  photoConsent: boolean;
  isMinor: boolean;
  guardianConsent: boolean;
  profileCompleted?: boolean;
  adminWelcomeSeen?: boolean;
  notificationPermissionStatus?: string;
  chatRestrictedUntil?: string | null;
  chatSuspendedReason?: string | null;
  notificationPrefs: {
    emailAlerts: boolean;
    eventAlerts: boolean;
    activityAlerts: boolean;
  } | null;
  createdAt: string;
}

export interface MembershipInfo {
  id: number;
  memberType: string;
  status: string;
  motivation: string | null;
  skills: string | null;
  joinedAt: string | null;
}

export interface MemberCardInfo {
  id: number;
  cardNumber: string;
  verificationToken: string;
  status: string;
  issuedAt: string;
  expiresAt: string;
}

export interface SessionData {
  user: UserProfile;
  membership: MembershipInfo | null;
  card: MemberCardInfo | null;
  partner: PartnerItem | null;
  unreadNotifications: number;
  needsDisplayNameSetup?: boolean;
  isReturningUser?: boolean;
  needsAdminWelcome?: boolean;
}

export interface PublicBootstrapData {
  settings: OrganizationSettings | null;
  projects: ProjectItem[];
  activities: ActivityItem[];
  news: NewsItem[];
  events: EventItem[];
  partners: PartnerItem[];
  supportingCompanies?: SupportingCompany[];
  responsibleEntities?: ResponsibleEntity[];
  supportConfig?: SupportConfig | null;
  gallery: GalleryItem[];
  heroSlides?: HeroSlideItem[];
  documents: DocumentItem[];
  announcements: AnnouncementItem[];
  activeMembersCount?: number;
}
