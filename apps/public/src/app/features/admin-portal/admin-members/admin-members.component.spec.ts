import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { signal } from '@angular/core';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { AdminMembersComponent } from './admin-members.component';
import { AdminStoreService, AdminMember } from '../../../core/services/admin-store.service';
import { ExperienceService } from '../../../core/services/experience.service';

describe('AdminMembersComponent - allocateNextPosition', () => {
  let component: AdminMembersComponent;
  let fixture: ComponentFixture<AdminMembersComponent>;
  const membersSignal = signal<AdminMember[]>([]);

  beforeEach(async () => {
    membersSignal.set([]);

    await TestBed.configureTestingModule({
      imports: [AdminMembersComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: { get: () => null } },
          },
        },
        {
          provide: AdminStoreService,
          useValue: {
            members: membersSignal,
            loadAllMembers: vi.fn().mockResolvedValue(undefined),
            updateMemberProfile: vi.fn().mockResolvedValue({ success: true }),
            getMemberById: (id: string) => membersSignal().find((m) => m.id === id),
          },
        },
        {
          provide: ExperienceService,
          useValue: {
            experiences: signal([]),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminMembersComponent);
    component = fixture.componentInstance;
  });

  it('should return 100 when there are no existing members with positions', () => {
    membersSignal.set([]);
    expect(component.allocateNextPosition()).toBe(100);
  });

  it('should return max + 1 when existing members have valid sequential positions', () => {
    membersSignal.set([
      { id: 'm1', position: 100 } as AdminMember,
      { id: 'm2', position: 101 } as AdminMember,
      { id: 'm3', position: 105 } as AdminMember,
    ]);
    expect(component.allocateNextPosition()).toBe(106);
  });

  it('should never return a position held by another member and skip occupied values', () => {
    membersSignal.set([
      { id: 'm1', position: 100 } as AdminMember,
      { id: 'm2', position: 101 } as AdminMember,
      { id: 'm3', position: 102 } as AdminMember,
    ]);
    // Base is 102 -> candidate is 103
    expect(component.allocateNextPosition()).toBe(103);

    // If 103 is occupied by someone
    membersSignal.set([
      { id: 'm1', position: 100 } as AdminMember,
      { id: 'm2', position: 101 } as AdminMember,
      { id: 'm3', position: 103 } as AdminMember, // 103 already occupied
    ]);
    // Max < 500 is 103 -> candidate is 104
    expect(component.allocateNextPosition()).toBe(104);
  });

  it('should exclude the member identified by excludeId from occupied positions', () => {
    membersSignal.set([
      { id: 'm1', position: 100 } as AdminMember,
      { id: 'm2', position: 101 } as AdminMember,
      { id: 'm3', position: 102 } as AdminMember,
    ]);
    // If excluding m3 (whose pos is 102), the other members only have 100 and 101
    // Max < 500 is 101 -> candidate is 102, and 102 is free because m3 is excluded!
    expect(component.allocateNextPosition('m3')).toBe(102);
  });

  it('should not let outlier positions >= 500 inflate the base sequence, but skip them if reached', () => {
    membersSignal.set([
      { id: 'm1', position: 100 } as AdminMember,
      { id: 'm2', position: 101 } as AdminMember,
      { id: 'm_outlier', position: 500 } as AdminMember,
    ]);
    // Should allocate 102, ignoring 500 for the baseline
    expect(component.allocateNextPosition()).toBe(102);

    // If candidate reaches 500, it must skip 500 to guarantee uniqueness
    membersSignal.set([
      { id: 'm1', position: 499 } as AdminMember,
      { id: 'm_outlier', position: 500 } as AdminMember,
    ]);
    // 499 + 1 = 500, but 500 is occupied, so it advances to 501
    expect(component.allocateNextPosition()).toBe(501);
  });

  it('should normalize selected member position uniquely using excludeId', () => {
    const memberToNormalize = { id: 'm_norm', position: 550, fullName: 'Test' } as AdminMember;
    membersSignal.set([
      { id: 'm1', position: 100 } as AdminMember,
      { id: 'm2', position: 101 } as AdminMember,
      memberToNormalize,
    ]);

    component.selectedMember.set(memberToNormalize);
    component.normalizeSelectedMemberPosition();

    // Since m_norm is excluded, remaining valid positions are 100, 101 -> next is 102
    expect(component.editPosition()).toBe(102);
  });

  it('should sort by # Socio descending by default and always keep waitlist at the bottom', () => {
    membersSignal.set([
      {
        id: 'wl-new',
        type: 'waitlist',
        email: 'wl-new@test.com',
        googleLinked: false,
        createdAt: '2026-12-08T10:00:00Z',
      } as AdminMember,
      {
        id: 'soc-127',
        type: 'socio',
        email: 's127@test.com',
        position: 127,
        googleLinked: true,
        createdAt: '2026-11-29T10:00:00Z',
      } as AdminMember,
      {
        id: 'soc-145',
        type: 'socio',
        email: 's145@test.com',
        position: 145,
        googleLinked: true,
        createdAt: '2026-12-07T10:00:00Z',
      } as AdminMember,
      {
        id: 'soc-130',
        type: 'socio',
        email: 's130@test.com',
        position: 130,
        googleLinked: true,
        createdAt: '2026-10-01T10:00:00Z',
      } as AdminMember,
      {
        id: 'wl-old',
        type: 'waitlist',
        email: 'wl-old@test.com',
        googleLinked: false,
        createdAt: '2026-11-01T10:00:00Z',
      } as AdminMember,
    ]);

    expect(component.sortOrder()).toBe('desc');
    expect(component.filteredMembers().map((m) => m.id)).toEqual([
      'soc-145',
      'soc-130',
      'soc-127',
      'wl-new',
      'wl-old',
    ]);
  });

  it('should sort by # Socio ascending (oldest first) while still keeping waitlist at the bottom', () => {
    membersSignal.set([
      {
        id: 'wl-new',
        type: 'waitlist',
        email: 'wl-new@test.com',
        googleLinked: false,
        createdAt: '2026-12-08T10:00:00Z',
      } as AdminMember,
      {
        id: 'soc-145',
        type: 'socio',
        email: 's145@test.com',
        position: 145,
        googleLinked: true,
        createdAt: '2026-12-07T10:00:00Z',
      } as AdminMember,
      {
        id: 'soc-100',
        type: 'socio',
        email: 's100@test.com',
        position: 100,
        googleLinked: true,
        createdAt: '2026-10-01T10:00:00Z',
      } as AdminMember,
      {
        id: 'soc-127',
        type: 'socio',
        email: 's127@test.com',
        position: 127,
        googleLinked: true,
        createdAt: '2026-11-29T10:00:00Z',
      } as AdminMember,
      {
        id: 'wl-old',
        type: 'waitlist',
        email: 'wl-old@test.com',
        googleLinked: false,
        createdAt: '2026-11-01T10:00:00Z',
      } as AdminMember,
    ]);

    component.sortOrder.set('asc');
    expect(component.filteredMembers().map((m) => m.id)).toEqual([
      'soc-100',
      'soc-127',
      'soc-145',
      'wl-old',
      'wl-new',
    ]);
  });
});
