import { useParams } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { TourPage } from './TourPage';

export function TourRoute(): ReactNode {
  const { tenant, tour } = useParams({ from: '/t/$tenant/$tour' });
  return <TourPage tenant={tenant} tour={tour} />;
}
