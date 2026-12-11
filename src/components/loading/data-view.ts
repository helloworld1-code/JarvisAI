import type { ComponentType } from 'react';
import { View, type ViewProps } from 'react-native';

/** View with react-native-web's dataSet (written as data-* attributes), which React Native's own types don't list */
export const DataView = View as ComponentType<ViewProps & { dataSet?: Record<string, string> }>;
