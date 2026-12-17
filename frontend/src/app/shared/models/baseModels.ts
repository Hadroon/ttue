export interface Idea {
  id: string;
  title: string;
  description: string;
  author: string;
  authorId?: number;
  authorUsername?: string;
  votes: number;
  voted?: boolean;
  category: string;
  status: 'New' | 'Under Review' | 'In Development' | 'Implemented';
  isMarked?: boolean;
  createdAt: Date;
  challengeId?: string;
}

export interface Challenge {
  id: number;
  creatorId?: number | null;
  creatorUsername?: string | null;
  type?: 'challenge' | 'proposal';
  category: string;
  title: string;
  description: string;
  urgency: 'Low' | 'Medium' | 'High' | 'Critical';
  participantCount: number;
  rewardPool?: string;
  deadline?: Date | string;
  tags: string[];
  votes: number;
  voted?: boolean;
  isMarked?: boolean;
  countryCode?: string | null; // ISO 3166-1 alpha-2; null = worldwide
  place?: string | null;
  language?: string; // ISO 639-1
  createdAt: string;
  updatedAt: string;
}

export interface ChallengeDraft {
  id: number;
  challengeId: number;
  creatorId: number;
  creatorUsername: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChallengeDraftRevision {
  id: number;
  draftId: number;
  editorId: number;
  editorUsername: string;
  content: string;
  createdAt: string;
}

export interface ChallengeDraftProposal {
  id: number;
  draftId: number;
  proposerId: number;
  proposerUsername: string;
  content: string;
  status: 'pending' | 'accepted' | 'rejected';
  resolvedAt: string | null;
  createdAt: string;
}

export interface Comment {
  id: string;
  author: string;
  authorId?: number;
  authorUsername?: string;
  authorRole?: string;
  content: string;
  createdAt: Date;
  votes: number;
  voted?: boolean;
  parentId?: string;
  replies?: Comment[];
  isMarked?: boolean;
  challengeId?: string;
  ideaId?: string;
  draftId?: string;
}