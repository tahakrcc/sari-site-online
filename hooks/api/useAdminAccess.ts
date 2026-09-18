import { useAction, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';

export function useAdminAccessStatus() { return useQuery(api.adminAccess.status, {}); }
export function useAdminAccessActions() { return { generateCode: useAction(api.adminAccess.generateCode) }; }
