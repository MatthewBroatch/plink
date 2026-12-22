import type { QuestId, QuestModule } from '../core/types';
import { darts } from './darts';
import { fireflies } from './fireflies';
import { fishing } from './fishing';
import { leaves } from './leaves';

export const QUESTS: Record<QuestId, QuestModule> = { fishing, leaves, fireflies, darts };
