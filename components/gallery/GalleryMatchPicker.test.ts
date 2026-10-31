import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ page: vi.fn(), more: vi.fn() }));
vi.mock('react-native', () => ({ FlatList: 'List', Pressable: 'Button', View: 'View', StyleSheet: { create: (v: unknown) => v } }));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeArea' }));
vi.mock('@/components/ui/AppModal', () => ({ AppModal: 'Modal' }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('@/hooks/api/useGalleryDashboard', () => ({ useGalleryMatchCandidates: s.page }));
import { GalleryMatchPicker } from './GalleryMatchPicker';
vi.stubGlobal('React', React);
beforeEach(() => { vi.clearAllMocks(); });
function children(value: any): any[] { return !value || typeof value !== 'object' ? [] : Array.isArray(value) ? value.flatMap(children) : [value, ...children(value.props?.children)]; }
it('keeps 1000 loaded cards virtualized, supports explicit continuation and closes with native back', () => {
 s.page.mockReturnValue({ results: Array.from({ length: 1000 }, (_, i) => ({ vehicleGameId: String(i), title: 'Car', marketValue: 100, ownerName: 'Owner' })), status: 'CanLoadMore', loadMore: s.more });
 const invite = vi.fn(), close = vi.fn();
 const tree = GalleryMatchPicker({ requestId: 'request' as any, busy: false, onClose: close, onInvite: invite });
 const list = children(tree).find(v => v.type === 'List');
 expect(list.props.data).toHaveLength(1000); expect(list.props.initialNumToRender).toBe(8);
 expect(invite).not.toHaveBeenCalled(); expect(s.more).not.toHaveBeenCalled();
 const card = list.props.renderItem({ item: list.props.data[999] });
 children(card).find(v => v.type === 'Button').props.onPress(); expect(invite).toHaveBeenCalledWith('999', 100);
 list.props.ListFooterComponent.props.onPress(); expect(s.more).toHaveBeenCalledExactlyOnceWith(12);
 tree.props.onRequestClose(); expect(close).toHaveBeenCalledOnce();
});
it.each(['CanLoadMore', 'LoadingMore', 'Exhausted'])('empty %s page keeps correct continuation controls', status => {
 s.page.mockReturnValue({ results: [], status, loadMore: s.more });
 const tree = GalleryMatchPicker({ requestId: 'request' as any, busy: true, onClose: vi.fn(), onInvite: vi.fn() });
 const list = children(tree).find(v => v.type === 'List');
 if (status === 'CanLoadMore') expect(list.props.ListFooterComponent.type).toBe('Button');
 if (status === 'LoadingMore') expect(list.props.ListFooterComponent.type).toBe('Text');
 if (status === 'Exhausted') expect(list.props.ListFooterComponent).toBeNull();
 expect(s.more).not.toHaveBeenCalled();
});
