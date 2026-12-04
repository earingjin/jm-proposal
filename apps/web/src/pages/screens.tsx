import type { ReactElement } from 'react';
import Sources from './Sources';
import Analysis from './Analysis';
import Fit from './Fit';

// 화면(Route)을 한곳에 모은다. 단계별로 화면을 만들 때마다 여기에 등록한다.
export const screenRoutes: { path: string; element: ReactElement }[] = [
  { path: 'sources', element: <Sources /> },
  { path: 'analysis', element: <Analysis /> },
  { path: 'fit', element: <Fit /> },
];
