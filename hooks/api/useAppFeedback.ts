import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export const useAppFeedbackStatus = () => useQuery(api.appFeedback.status);
export const useSubmitAppFeedback = () => useMutation(api.appFeedback.submit);
