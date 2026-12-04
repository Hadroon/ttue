import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { ChallengeCard } from './challenge-card';
import { translocoTesting } from '../../i18n/transloco-testing';
import { Challenge } from '../../models/baseModels';
import { AuthService } from '../../services/auth.service';

describe('ChallengeCard', () => {
  let component: ChallengeCard;
  let fixture: ComponentFixture<ChallengeCard>;

  const mockChallenge: Challenge = {
    id: 1,
    creatorUsername: 'testuser',
    category: 'Environment',
    title: 'Test Challenge',
    description: 'Test description',
    urgency: 'High',
    participantCount: 100,
    rewardPool: '$10,000',
    deadline: new Date('2025-12-31'),
    tags: ['test', 'example'],
    votes: 50,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z'
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ChallengeCard, translocoTesting()],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: AuthService, useValue: { isLoggedIn: signal(false) } },
        { provide: MatDialog, useValue: { open: jasmine.createSpy('open') } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ChallengeCard);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('challenge', mockChallenge);
    component.ideasCount = 5;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should display challenge information', () => {
    const compiled = fixture.nativeElement;
    expect(compiled.querySelector('h3').textContent).toContain('Test Challenge');
    expect(compiled.querySelector('.challenge-description').textContent).toContain('Test description');
    expect(compiled.querySelector('.challenge-proposer').textContent).toContain('Proposed by testuser');
    expect(compiled.querySelector('.challenge-proposer-link').getAttribute('href')).toBe('/profile/testuser');
  });

  it('should show the topic chip for categorised challenges', () => {
    expect(fixture.nativeElement.querySelector('.chip')?.textContent.trim()).toBe('Environment');
  });

  it('should hide the topic chip for "Other"', () => {
    fixture.componentRef.setInput('challenge', { ...mockChallenge, category: 'Other' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.chip')).toBeNull();
  });

  it('should show no location or language chip for a worldwide English challenge', () => {
    fixture.componentRef.setInput('challenge', { ...mockChallenge, countryCode: null, place: null, language: 'en' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.location-chip')).toBeNull();
    expect(fixture.nativeElement.querySelector('.language-chip')).toBeNull();
  });

  it('should show the location and the native language name of a non-English challenge', () => {
    fixture.componentRef.setInput('challenge', { ...mockChallenge, countryCode: 'HU', place: 'Budapest', language: 'hu' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.location-chip').textContent.trim()).toBe('Budapest, Hungary');
    const language = fixture.nativeElement.querySelector('.language-chip');
    expect(language.textContent.trim()).toBe('Magyar');
    expect(language.getAttribute('lang')).toBe('hu');

    fixture.componentRef.setInput('challenge', { ...mockChallenge, countryCode: 'HU', place: null });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.location-chip').textContent.trim()).toBe('Hungary');
  });

  it('should emit voteChallenge event when vote button is clicked', () => {
    spyOn(component.voteChallenge, 'emit');
    const voteButton = fixture.nativeElement.querySelector('.vote-btn-large');
    voteButton.click();
    expect(component.voteChallenge.emit).toHaveBeenCalledWith(1);
  });

  it('should return correct urgency class', () => {
    expect(component.getUrgencyClass('Critical')).toBe('urgency-critical');
    expect(component.getUrgencyClass('High')).toBe('urgency-high');
    expect(component.getUrgencyClass('Medium')).toBe('urgency-medium');
    expect(component.getUrgencyClass('Low')).toBe('urgency-low');
  });

  it('should format deadline correctly', () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    expect(component.formatDeadline(tomorrow)).toBe('Due tomorrow');

    const nextWeek = new Date();
    nextWeek.setDate(nextWeek.getDate() + 7);
    expect(component.formatDeadline(nextWeek)).toContain('days left');
  });
});
