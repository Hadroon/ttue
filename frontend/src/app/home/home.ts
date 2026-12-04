import { Component, inject, OnInit, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Header, Footer, ChallengeGrid2x2, ChallengeCard, ChallengeIdeas, Comments, ChallengeItem, DemoCard } from '../shared/components';
import { ApiService, FeaturedChallenge, Idea as ApiIdea, Comment as ApiComment } from '../shared/services/api.service';
import { environment } from '../shared/environments/environment';
import { Challenge, Idea, Comment } from '../shared/models/baseModels';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog } from '@angular/material/dialog';
import { AddChallengeModalComponent } from '../shared/components/add-challenge-modal/add-challenge-modal';
import { DonationModalComponent } from '../shared/components/donation-modal/donation-modal';
import { FeedbackModalComponent } from '../shared/components/feedback-modal/feedback-modal';
import { AuthGuardService } from '../shared/services/auth-guard.service';
import { AuthService } from '../shared/services/auth.service';

import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
@Component({
  selector: 'app-home',
  imports: [TranslocoDirective, RouterLink, Header, Footer, ChallengeItem, MatIconModule, DemoCard],
  templateUrl: './home.html',
  styleUrl: './home.css'
})
export class Home implements OnInit {
  private readonly transloco = inject(TranslocoService);
  environment = environment;
  apiService = inject(ApiService);
  dialog = inject(MatDialog);
  authGuard = inject(AuthGuardService);
  authService = inject(AuthService);
  activeTab: 'challenges' | 'ideas' = 'challenges';
  challenges = signal<Challenge[]>([]);
  isLoadingChallenges = false;
  featuredChallenges = signal<Challenge[]>([]);
  featuredIdeasMap = signal<Map<number, Idea[]>>(new Map());
  featuredIdeaCountMap = signal<Map<number, number>>(new Map());
  featuredCommentsMap = signal<Map<number, Comment[]>>(new Map());
  isLoadingFeatured = false;
  stats = signal({ challenges: 0, ideas: 0, actions: 0 });

  ngOnInit() {
    this.apiService.getPublicStats().subscribe({
      next: (s) => this.stats.set(s),
      error: (e) => console.error('Error loading stats:', e)
    });
    this.loadFeaturedChallenge();
    // Refresh voted state now that requests carry the auth token
    this.authService.loginSuccess$.subscribe(() => this.loadFeaturedChallenge());
  }

  loadFeaturedChallenge() {
    this.isLoadingFeatured = true;
    this.apiService.getFeaturedChallenge().subscribe({
      next: (featuredList) => {
        const challengesList: Challenge[] = [];
        const ideasMap = new Map<number, Idea[]>();
        const ideaCountMap = new Map<number, number>();
        const commentsMap = new Map<number, Comment[]>();
        
        // Process each featured challenge
        featuredList.forEach(featured => {
          // Convert API Challenge to component Challenge model
          const challenge: Challenge = {
            ...featured.challenge,
            deadline: featured.challenge.deadline ? new Date(featured.challenge.deadline) : undefined
          };
          challengesList.push(challenge);
          ideaCountMap.set(challenge.id, featured.ideaCount);
          
          // Convert API Idea to component Idea model
          if (featured.topIdea) {
            const idea: Idea = {
              id: featured.topIdea.id.toString(),
              title: featured.topIdea.title,
              description: featured.topIdea.content,
              author: featured.topIdea.authorDisplayName || featured.topIdea.authorUsername || this.transloco.translate('common.unknown'),
              authorUsername: featured.topIdea.authorUsername,
              votes: featured.topIdea.score,
              category: featured.challenge.category,
              status: 'Under Review',
              createdAt: new Date(featured.topIdea.createdAt || Date.now()),
              challengeId: featured.challenge.id.toString(),
              voted: featured.topIdea.voted || false
            };
            ideasMap.set(challenge.id, [idea]);
          } else {
            ideasMap.set(challenge.id, []);
          }
          
          // Convert API Comments to component Comment model
          const comments: Comment[] = featured.comments.map((c: ApiComment) => ({
            id: c.id.toString(),
            author: c.authorDisplayName || c.authorUsername || this.transloco.translate('common.unknown'),
            authorUsername: c.authorUsername,
            content: c.content,
            createdAt: new Date(c.createdAt || Date.now()),
            votes: c.score,
            parentId: c.parentId?.toString(),
            challengeId: c.challengeId?.toString(),
            voted: c.voted || false
          }));
          commentsMap.set(challenge.id, comments);
        });
        
        this.featuredChallenges.set(challengesList);
        this.featuredIdeasMap.set(ideasMap);
        this.featuredIdeaCountMap.set(ideaCountMap);
        this.featuredCommentsMap.set(commentsMap);
        
        this.isLoadingFeatured = false;
      },
      error: (error) => {
        console.error('Error loading featured challenges:', error);
        this.isLoadingFeatured = false;
        // Set to empty on error
        this.featuredChallenges.set([]);
        this.featuredIdeasMap.set(new Map());
        this.featuredIdeaCountMap.set(new Map());
        this.featuredCommentsMap.set(new Map());
      }
    });
  }

  // getIdeasCount(challengeId: string): number {
  //   return this.ideas.filter(i => i.challengeId === challengeId).length;
  // }

  onVoteChallenge(challengeId: number) {
    if (!this.authGuard.requireAuth('authRequired.voteOnThisChallenge')) {
      return;
    }
    this.apiService.voteChallenge(challengeId).subscribe({
      next: (response: { message: string; voted: boolean }) => {
        const voted = response.voted;
        this.featuredChallenges.update(challenges => 
          challenges.map(c => 
            c.id === challengeId 
              ? { ...c, votes: c.votes + (voted ? 1 : -1), voted }
              : c
          )
        );
      },
      error: (error) => {
        console.error('Error voting on challenge:', error);
      }
    });
  }

  switchTab(tabName: 'challenges' | 'ideas') {
    this.activeTab = tabName;
  }

  getUrgencyClass(urgency: string): string {
    switch (urgency) {
      case 'Critical': return 'urgency-critical';
      case 'High': return 'urgency-high';
      case 'Medium': return 'urgency-medium';
      default: return 'urgency-low';
    }
  }

  getStatusClass(status: string): string {
    switch (status) {
      case 'Implemented': return 'status-implemented';
      case 'In Development': return 'status-development';
      case 'Under Review': return 'status-review';
      default: return 'status-new';
    }
  }

  formatDeadline(deadline?: Date): string {
    if (!deadline) return '';
    const now = new Date();
    const timeDiff = deadline.getTime() - now.getTime();
    const daysDiff = Math.ceil(timeDiff / (1000 * 3600 * 24));
    
    if (daysDiff < 0) return 'Deadline passed';
    if (daysDiff === 0) return 'Due today';
    if (daysDiff === 1) return 'Due tomorrow';
    if (daysDiff < 30) return `${daysDiff} days left`;
    
    const monthsDiff = Math.ceil(daysDiff / 30);
    return `${monthsDiff} month${monthsDiff > 1 ? 's' : ''} left`;
  }

  onVoteIdea(ideaId: string) {
    if (!this.authGuard.requireAuth('authRequired.voteOnThisIdea')) {
      return;
    }
    const postId = parseInt(ideaId);
    this.apiService.voteIdea(postId).subscribe({
      next: (response: { message: string; score: number; voted: boolean }) => {
        const voted = response.voted;
        this.featuredIdeasMap.update(ideasMap => {
          const newMap = new Map(ideasMap);
          newMap.forEach((ideas, challengeId) => {
            const updatedIdeas = ideas.map(i => 
              i.id === ideaId
                ? { ...i, votes: i.votes + (voted ? 1 : -1), voted }
                : i
            );
            newMap.set(challengeId, updatedIdeas);
          });
          return newMap;
        });
      },
      error: (error: any) => {
        console.error('Error voting on idea:', error);
      }
    });
  }

  onVoteComment(commentId: string) {
    if (!this.authGuard.requireAuth('authRequired.voteOnThisComment')) {
      return;
    }
    const commentIdNum = parseInt(commentId);
    this.apiService.voteComment(commentIdNum).subscribe({
      next: (response: { message: string; score: number; voted: boolean }) => {
        const voted = response.voted;
        this.featuredCommentsMap.update(commentsMap => {
          const newMap = new Map(commentsMap);
          newMap.forEach((comments, challengeId) => {
            const updatedComments = comments.map(c => 
              c.id === commentId
                ? { ...c, votes: c.votes + (voted ? 1 : -1), voted }
                : c
            );
            newMap.set(challengeId, updatedComments);
          });
          return newMap;
        });
      },
      error: (error) => {
        console.error('Error voting on comment:', error);
      }
    });
  }

  getIdeasForChallenge(challengeId: number): Idea[] {
    return this.featuredIdeasMap().get(challengeId) || [];
  }

  getIdeaCountForChallenge(challengeId: number): number {
    return this.featuredIdeaCountMap().get(challengeId) ?? 0;
  }

  getCommentsForChallenge(challengeId: number): Comment[] {
    return this.featuredCommentsMap().get(challengeId) || [];
  }

  openSignIn() {
    this.authGuard.requireAuth('authRequired.followChallengesAndSeeWhatChanged');
  }

  openFeedbackModal() {
    this.dialog.open(FeedbackModalComponent, {
      width: '560px',
      maxWidth: '90vw'
    });
  }

  openDonationModal() {
    this.dialog.open(DonationModalComponent, {
      width: '520px',
      maxWidth: '90vw'
    });
  }

  openAddChallengeModal() {
    const dialogRef = this.dialog.open(AddChallengeModalComponent, {
      width: '600px',
      maxWidth: '90vw',
      panelClass: 'add-challenge-modal'
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result && result.success) {
        // Reload challenges to show the new one
        this.loadFeaturedChallenge();
      }
    });
  }
}
