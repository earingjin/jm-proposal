import type { ReactElement } from 'react';
import Sources from './Sources';
import Analysis from './Analysis';
import Fit from './Fit';
import ComingSoon from './ComingSoon';
import Matrix from './Matrix';
import Themes from './Themes';
import Programs from './Programs';

// 화면(Route)을 한곳에 모은다. 단계별로 화면을 만들 때마다 ComingSoon 자리를 실제 화면으로 바꾼다.
const soon = (key: string, path = key) => ({ path, element: <ComingSoon screenKey={key} /> });
export const screenRoutes: { path: string; element: ReactElement }[] = [
  { path: 'sources', element: <Sources /> },
  { path: 'analysis', element: <Analysis /> },
  { path: 'fit', element: <Fit /> },
  { path: 'matrix', element: <Matrix /> },
  { path: 'themes', element: <Themes /> },
  { path: 'programs', element: <Programs /> },
  soon('outline'), soon('editor'), soon('editor', 'editor/:pageId'), soon('crosswalk'),
  soon('review'), soon('comments'), soon('rehearsal'), soon('submit'),
  soon('result'),
];
