import { create } from 'zustand';
export const useTutorialForm = create<{ vehicleId: string; photos: number }>(() => ({ vehicleId: '', photos: 0 }));
