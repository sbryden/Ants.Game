import { describe, expect, it } from 'vitest';
import { ENERGY_CONFIG } from '../../config/sim';
import { Ant } from '../Ant';
import { AntState } from '../AntState';
import {
  changeState,
  DEFAULT_TRANSITION_CONFIG,
  evaluateStateTransition,
} from '../behaviors/BehaviorStateMachine';
import { createSeededRandom } from '../prng';

describe('BehaviorStateMachine', () => {
  it('transitions IDLE -> WANDERING deterministically when rng is below threshold', () => {
    const ant = new Ant(0, 100, 100, 0, 100, createSeededRandom(1));
    ant.state = AntState.IDLE;

    expect(evaluateStateTransition(ant, 0.5, DEFAULT_TRANSITION_CONFIG, () => 0.0)).toBe(
      AntState.WANDERING
    );
    expect(evaluateStateTransition(ant, 0.5, DEFAULT_TRANSITION_CONFIG, () => 0.9999)).toBe(
      AntState.IDLE
    );
  });

  it('respects minimum wandering duration before normal transitions', () => {
    const ant = new Ant(0, 100, 100, 0, 100, createSeededRandom(1));
    ant.state = AntState.WANDERING;
    ant.energy = ENERGY_CONFIG.MAX_ENERGY;
    ant.timeInCurrentState = DEFAULT_TRANSITION_CONFIG.wanderingMinDuration * 0.5;

    // Even with rng() = 0, should not transition before minDuration when well-fed
    expect(evaluateStateTransition(ant, 0.5, DEFAULT_TRANSITION_CONFIG, () => 0.0)).toBe(
      AntState.WANDERING
    );

    // Once minDuration is reached, transitions to FORAGING when rng() = 0
    ant.timeInCurrentState = DEFAULT_TRANSITION_CONFIG.wanderingMinDuration;
    expect(evaluateStateTransition(ant, 0.5, DEFAULT_TRANSITION_CONFIG, () => 0.0)).toBe(
      AntState.FORAGING
    );
  });

  it('biases hungry ants toward RETURNING even before minimum state duration', () => {
    const ant = new Ant(0, 100, 100, 0, 100, createSeededRandom(1));
    ant.state = AntState.WANDERING;
    ant.energy = ENERGY_CONFIG.THRESHOLDS.HUNGER - 5;
    ant.timeInCurrentState = 0;

    expect(evaluateStateTransition(ant, 0.5, DEFAULT_TRANSITION_CONFIG, () => 0.0)).toBe(
      AntState.RETURNING
    );
  });

  it('resets timeInCurrentState when state changes', () => {
    const ant = new Ant(0, 100, 100, 0, 100, createSeededRandom(1));
    ant.timeInCurrentState = 4.5;

    changeState(ant, AntState.IDLE);
    expect(ant.timeInCurrentState).toBe(4.5);

    changeState(ant, AntState.FORAGING);
    expect(ant.state).toBe(AntState.FORAGING);
    expect(ant.timeInCurrentState).toBe(0);
  });
});
