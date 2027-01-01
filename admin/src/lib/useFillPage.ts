import { useEffect, useState } from 'react';

// A filtered batch can be empty while later pages still have matches.
export function useFillPage(page: { status: string; loadMore: (count: number) => void }, matches: number, size: number) {
  const { status, loadMore } = page;
  useEffect(() => {
    if (status === 'CanLoadMore' && matches < size) loadMore(size);
  }, [status, matches, size, loadMore]);
}

export function useSearchTerm(input: string) {
  const [term, setTerm] = useState('');
  useEffect(() => {
    const timeout = setTimeout(() => setTerm(input.trim()), 350);
    return () => clearTimeout(timeout);
  }, [input]);
  return term;
}
