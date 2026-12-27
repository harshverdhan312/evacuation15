import * as THREE from 'three';
import { EventBus } from './EventBus';
import { GameLoop } from './GameLoop';
import { Settings, getUnlockedChapter, unlockChapter } from './Settings';
import type {
  AppState,
  CapabilityReport,
  Disposable,
  ItemDefinition,
  ObjectiveDefinition,
  SaveSnapshot,
} from './Types';
import { AssetManager } from '@/engine/AssetManager';
import { AudioManager } from '@/engine/AudioManager';
import { InputManager } from '@/engine/InputManager';
import { PhysicsWorld } from '@/engine/PhysicsWorld';
import { RenderManager } from '@/engine/RenderManager';
import { AbilitySystem } from '@/gameplay/AbilitySystem';
import { InteractionSystem } from '@/gameplay/InteractionSystem';
import { InventorySystem } from '@/gameplay/InventorySystem';
import { NarrativeSystem } from '@/gameplay/NarrativeSystem';
import { ObjectiveSystem } from '@/gameplay/ObjectiveSystem';
import { PlayerController } from '@/gameplay/PlayerController';
import {
  AUTOSAVE_SLOT_ID,
  SAVE_SCHEMA_VERSION,
  SaveManager,
  parseImportedSaveJson,
} from '@/persistence/SaveManager';
import { AlderwoodStreetScene } from '@/scenes/AlderwoodStreetScene';
import { Apartment4BScene } from '@/scenes/Apartment4BScene';
import { BuildingInteriorScene } from '@/scenes/BuildingInteriorScene';
import { Ch2EvacuationScene } from '@/scenes/Ch2EvacuationScene';
import { Ch3FirstContactScene } from '@/scenes/Ch3FirstContactScene';
import { Ch4DiscoveryScene } from '@/scenes/Ch4DiscoveryScene';
import { Ch5TransformationScene } from '@/scenes/Ch5TransformationScene';
import { Ch6TruthScene } from '@/scenes/Ch6TruthScene';
import type { ErrorOverlay } from '@/ui/ErrorOverlay';
import { MenuShell } from '@/ui/MenuShell';
import { PlayerHud } from '@/ui/PlayerHud';

type ActiveCellId =
  | 'cell_apt_4b'
  | 'cell_bldg_interior'
  | 'cell_alderwood_street'
  | 'cell_ch2_evacuation'
  | 'cell_ch3_first_contact'
  | 'cell_ch4_discovery'
  | 'cell_ch5_transformation'
  | 'cell_ch6_truth';
type ActiveScene =
  | Apartment4BScene
  | BuildingInteriorScene
  | AlderwoodStreetScene
  | Ch2EvacuationScene
  | Ch3FirstContactScene
  | Ch4DiscoveryScene
  | Ch5TransformationScene
  | Ch6TruthScene;

interface I18nTable {
  [key: string]: string;
}

/**
 * Composition root coordinating engine lifecycle, Rapier3D physics,
 * PlayerController, Interaction/Inventory/Narrative/Objective/Save systems,
 * Pointer Lock, quality presets, context-loss recovery, and dev telemetry.
 */
export class GameCore implements Disposable {
  readonly bus: EventBus;
  readonly settings: Settings;
  readonly assets: AssetManager;
  readonly audio: AudioManager;
  readonly renderer: RenderManager;
  readonly input: InputManager;
  readonly loop: GameLoop;
  readonly inventory: InventorySystem;
  readonly objectives: ObjectiveSystem;
  readonly narrative: NarrativeSystem;
  readonly saves: SaveManager;
  readonly abilities: AbilitySystem;

  private physics: PhysicsWorld | null = null;
  private interaction: InteractionSystem | null = null;
  private activeCellId: ActiveCellId = 'cell_apt_4b';
  private aptScene: Apartment4BScene | null = null;
  private bldgScene: BuildingInteriorScene | null = null;
  private streetScene: AlderwoodStreetScene | null = null;
  private ch2Scene: Ch2EvacuationScene | null = null;
  private ch3Scene: Ch3FirstContactScene | null = null;
  private ch4Scene: Ch4DiscoveryScene | null = null;
  private ch5Scene: Ch5TransformationScene | null = null;
  private ch6Scene: Ch6TruthScene | null = null;
  private player: PlayerController | null = null;
  private hud: PlayerHud | null = null;
  private menu: MenuShell | null = null;
  private transitioning = false;
  private startedPlaying = false;
  private endCardActive = false;
  private menuCamTime = 0;
  private playerHealth = 100;
  private aptObjectives: ObjectiveDefinition[] = [];
  private bldgObjectives: ObjectiveDefinition[] = [];
  private streetObjectives: ObjectiveDefinition[] = [];
  private ch2Objectives: ObjectiveDefinition[] = [];
  private ch3Objectives: ObjectiveDefinition[] = [];
  private ch4Objectives: ObjectiveDefinition[] = [];
  private ch5Objectives: ObjectiveDefinition[] = [];
  private ch6Objectives: ObjectiveDefinition[] = [];

  private readonly errorOverlay: ErrorOverlay;
  private readonly uiRoot: HTMLElement;
  private state: AppState = 'BOOT';
  private i18n: I18nTable = {};
  private debugDispose: (() => void) | null = null;
  private readonly unsubs: Array<() => void> = [];
  private shellEl: HTMLElement | null = null;
  private showColliders = false;
  private playtimeSec = 0;

  private readonly onGlobalKeyBound = (e: KeyboardEvent): void =>
    this.handleGlobalShortcuts(e);
  private readonly onGlobalKeyUpBound = (e: KeyboardEvent): void => {
    if (e.code === 'KeyV') this.abilities.setShield(false);
  };
  private readonly onMouseDownBound = (e: MouseEvent): void => {
    if (!this.input.isPointerLocked || !this.ch5Scene || !this.player) return;
    if (e.button === 2) {
      const dir = this.player.camera.getWorldDirection(new THREE.Vector3());
      this.ch5Scene.tryGrabCore(this.player.camera.position, dir);
    } else if (e.button === 0 && this.ch5Scene.isHoldingCore) {
      const dir = this.player.camera.getWorldDirection(new THREE.Vector3());
      this.ch5Scene.launchCore(dir);
    }
  };
  private readonly onMouseUpBound = (e: MouseEvent): void => {
    if (e.button === 2 && this.ch5Scene) {
      this.ch5Scene.releaseCore();
    }
  };
  private readonly onContextMenuBound = (e: MouseEvent): void => {
    if (this.input.isPointerLocked) e.preventDefault();
  };

  constructor(
    canvas: HTMLCanvasElement,
    uiRoot: HTMLElement,
    errorOverlay: ErrorOverlay,
    capabilities: CapabilityReport
  ) {
    this.uiRoot = uiRoot;
    this.errorOverlay = errorOverlay;
    this.bus = new EventBus();
    this.settings = new Settings(this.bus, capabilities.recommendedPreset);
    this.assets = new AssetManager();
    this.audio = new AudioManager(this.bus, this.settings);
    this.renderer = new RenderManager(canvas, this.settings, this.bus);
    this.input = new InputManager(canvas, this.bus, this.settings);
    this.inventory = new InventorySystem(this.bus);
    this.objectives = new ObjectiveSystem(this.bus, (k) => this.t(k, k));
    this.narrative = new NarrativeSystem(this.bus, this.objectives);
    this.saves = new SaveManager();
    this.abilities = new AbilitySystem(this.bus);

    this.loop = new GameLoop({
      onFixedUpdate: (fixedDt) => this.handleFixedUpdate(fixedDt),
      onUpdate: (dt) => this.handleUpdate(dt),
      onRender: () => this.handleRender(),
      onFrameStats: (stats) => this.emitTelemetry(stats),
    });

    window.addEventListener('keydown', this.onGlobalKeyBound);
    window.addEventListener('keyup', this.onGlobalKeyUpBound);
    window.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    canvas.addEventListener('contextmenu', this.onContextMenuBound);

    this.unsubs.push(
      this.bus.on('settings:qualityChanged', () => {
        this.currentScene?.applyQuality(this.settings.presetConfig);
      }),
      this.bus.on('settings:updated', () => {
        this.renderer.handleResize();
      }),
      this.bus.on('debug:toggleColliders', () => {
        this.showColliders = !this.showColliders;
        if (this.currentScene && this.physics) {
          this.physics.syncDebugWireframe(this.currentScene.scene, this.showColliders);
        }
      }),
      this.bus.on('debug:resetPlayer', () => {
        this.player?.respawn();
      }),
      this.bus.on('debug:quickSave', () => {
        void this.saveCheckpoint('manual_quick');
      }),
      this.bus.on('debug:quickLoad', () => {
        void this.loadCheckpoint();
      }),
      this.bus.on('debug:clearSave', () => {
        void this.clearCheckpointAndReset();
      }),
      this.bus.on('debug:jumpBuilding', () => {
        this.audio.unlock();
        if (!this.inventory.hasItem('flashlight')) {
          this.inventory.addItem('flashlight', 1);
        }
        if (!this.inventory.hasItem('phone')) {
          this.inventory.addItem('phone', 1);
        }
        if (!this.inventory.hasItem('apt_keys')) {
          this.inventory.addItem('apt_keys', 1);
        }
        this.transitionToBuilding();
      }),
      this.bus.on('debug:jumpStreet', () => {
        this.audio.unlock();
        this.transitionToStreet();
      }),
      this.bus.on('save:slotAction', ({ action, slotId, json }) => {
        void this.handleSaveSlotAction(action, slotId, json);
      }),
      this.bus.on('ability:stateChanged', (snap) => {
        this.player?.setViewmodelGraft(
          snap.unlocked,
          snap.perceptionActive || snap.shieldActive || snap.telekinesisHolding
        );
      }),
      this.bus.on('ability:pulseFired', () => {
        this.player?.triggerPulseKick();
      }),
      this.bus.on('camera:shake', ({ intensity, durationSec }) => {
        this.player?.addShake(intensity, durationSec);
      }),
      this.bus.on('menu:action', ({ action }) => {
        this.audio.unlock();
        if (action === 'play') {
          this.startedPlaying = true;
          this.endCardActive = false;
          this.menu?.hideAll();
          this.input.requestPointerLock();
          this.playWakeUpSequence();
        } else if (action === 'continue') {
          this.startedPlaying = true;
          this.endCardActive = false;
          this.menu?.hideAll();
          this.input.requestPointerLock();
        } else if (action === 'new_game') {
          this.startedPlaying = true;
          this.endCardActive = false;
          this.menu?.hideAll();
          void this.clearCheckpointAndReset().then(() => {
            this.input.requestPointerLock();
          });
        } else if (action === 'resume') {
          this.menu?.hideAll();
          this.input.requestPointerLock();
        } else if (action === 'restart') {
          this.menu?.hideAll();
          void this.loadCheckpoint().then(() => {
            this.input.requestPointerLock();
          });
        } else if (action === 'main_menu') {
          this.startedPlaying = false;
          this.endCardActive = false;
          this.hud?.closeModals();
          this.input.exitPointerLock();
          this.setState('MENU');
          this.menu?.showMainMenu();
        } else if (action === 'clear_all_data') {
          this.startedPlaying = false;
          this.endCardActive = false;
          this.hud?.closeModals();
          this.input.exitPointerLock();
          this.settings.resetAllData();
          void this.clearCheckpointAndReset(false).then(() => {
            this.menu?.setHasSave(false);
            this.menu?.setUnlockedChapter(1);
            this.setState('MENU');
            this.menu?.showMainMenu();
            this.bus.emit('save:toast', {
              text: 'All game data cleared — ready for a fresh start',
            });
          });
        }
      }),
      this.bus.on('chapter:jump', ({ chapterId }) => {
        const requested =
          chapterId === 'ch2'
            ? 2
            : chapterId === 'ch3'
              ? 3
              : chapterId === 'ch4'
                ? 4
                : chapterId === 'ch5'
                  ? 5
                  : chapterId === 'ch6'
                    ? 6
                    : 1;
        // Enforce sequential story progression: never allow skipping locked chapters.
        if (requested > getUnlockedChapter()) {
          this.bus.emit('save:toast', {
            text: `Complete Chapter ${requested - 1} first`,
          });
          return;
        }
        this.audio.unlock();
        this.endCardActive = false;
        this.startedPlaying = true;
        this.hud?.closeModals();
        this.menu?.hideAll();
        this.ensureStarterGear();
        if (chapterId === 'ch2') this.transitionToCh2();
        else if (chapterId === 'ch3') this.transitionToCh3();
        else if (chapterId === 'ch4') this.transitionToCh4();
        else if (chapterId === 'ch5') this.transitionToCh5();
        else if (chapterId === 'ch6') this.transitionToCh6();
        this.input.requestPointerLock();
      }),
      this.bus.on('episode:endingChosen', ({ choice }) => {
        this.narrative.setFlag('ch6.ending_chosen', choice);
        this.ch6Scene?.igniteOrbitalBeacons();
        this.audio.playDirectivePulse();
        this.endCardActive = true;
        this.bus.emit('wakeup:fade', { opacity: 1.0 });
        this.narrative.showSubtitle(
          this.t('sub.ch6_stinger', 'The Relay answered back.'),
          4.2,
          'EPISODE 1'
        );
        this.narrative.playSequence([
          {
            waitSec: 2.2,
            run: () => {
              this.input.exitPointerLock();
              this.bus.emit('episode:complete', { choice });
            },
          },
        ]);
      }),
      this.bus.on('prologue:complete', () => {
        const next = unlockChapter(2);
        this.menu?.setUnlockedChapter(next);
        this.endCardActive = true;
        this.input.exitPointerLock();
        this.setState('PAUSED');
      }),
      this.bus.on('prologue:replay', () => {
        this.endCardActive = false;
        this.startedPlaying = true;
        this.menu?.hideAll();
        void this.clearCheckpointAndReset().then(() => {
          this.input.requestPointerLock();
        });
      }),
      this.bus.on('audio:toggleMute', () => {
        this.audio.unlock();
        const muted = this.audio.toggleMute();
        this.bus.emit('save:toast', {
          text: muted ? 'Audio muted [M]' : 'Audio unmuted [M]',
        });
      }),
      this.bus.on('note:open', () => {
        this.input.exitPointerLock();
        this.setState('PAUSED');
      }),
      this.bus.on('laptop:open', () => {
        this.audio.unlock();
        this.input.exitPointerLock();
        this.setState('PAUSED');
        this.audio.speakLine(
          'This is an urgent Port Halcyon civil-defense directive. Regional telemetry has detected unidentified extraterrestrial objects entering low atmosphere. All residents of District 4 are ordered to evacuate immediately to Evacuation Zone E-15, fifteen kilometres northeast along Ring Road. Take keys, portable light, water, and identification. Do not use residential elevators. Remain calm.',
          { pitch: 0.94, rate: 0.98, radioStatic: true }
        );
      }),
      this.bus.on('laptop:close', ({ completedBroadcast }) => {
        if (completedBroadcast && !this.narrative.hasFlag('prologue.broadcast_watched')) {
          this.audio.playSfx('glitch_spike');
          this.audio.setTension(0.6);
          this.narrative.setFlag('prologue.broadcast_watched', true);
          this.narrative.showSubtitle(
            this.t(
              'sub.broadcast_done',
              'Evacuation Zone E-15… 15 km northeast. I need my phone, keys, flashlight, and supplies.'
            ),
            4.5,
            'DAN'
          );
          this.aptScene?.evaluateSupplyGoal();
          void this.saveCheckpoint('apt_broadcast_done');
        }
      }),
      this.bus.on('phone:open', () => {
        this.audio.unlock();
        this.input.exitPointerLock();
        this.setState('PAUSED');
      }),
      this.bus.on('input:pointerLockChanged', ({ locked }) => {
        if (locked) this.audio.unlock();
        if (this.state === 'CONTEXT_LOST' || this.state === 'ERROR') return;
        if (locked) {
          this.menu?.hideAll();
          this.setState('PLAYING');
        } else {
          if (!this.startedPlaying || this.endCardActive || this.hud?.hasOpenModal) {
            this.setState('PAUSED');
          } else {
            this.setState('PAUSED');
            this.menu?.showPauseMenu();
          }
        }
      }),
      this.bus.on('renderer:contextLost', () => {
        this.loop.setPaused(true);
        this.setState('CONTEXT_LOST');
        this.errorOverlay.show(
          this.t('meta.title', 'EVACUATION 15'),
          this.t(
            'status.context_lost',
            'Graphics context interrupted — recovering…'
          ),
          true
        );
      }),
      this.bus.on('renderer:contextRestored', () => {
        this.errorOverlay.hide();
        this.currentScene?.applyQuality(this.settings.presetConfig);
        this.loop.setPaused(false);
        this.setState(this.input.isPointerLocked ? 'PLAYING' : 'PAUSED');
      })
    );
  }

  private get currentScene(): ActiveScene | null {
    if (this.activeCellId === 'cell_apt_4b') return this.aptScene;
    if (this.activeCellId === 'cell_bldg_interior') return this.bldgScene;
    if (this.activeCellId === 'cell_alderwood_street') return this.streetScene;
    if (this.activeCellId === 'cell_ch2_evacuation') return this.ch2Scene;
    if (this.activeCellId === 'cell_ch3_first_contact') return this.ch3Scene;
    if (this.activeCellId === 'cell_ch4_discovery') return this.ch4Scene;
    if (this.activeCellId === 'cell_ch5_transformation') return this.ch5Scene;
    return this.ch6Scene;
  }

  get appState(): AppState {
    return this.state;
  }

  async start(): Promise<void> {
    this.setState('LOADING');
    this.menu = new MenuShell(this.uiRoot, this.bus, this.settings);
    this.menu.setLoadingProgress(0.18, 'Loading localization & schemas…');

    const [i18nData, itemCatalog, aptDefs, bldgDefs, streetDefs, ch2Defs, ch3Defs, ch4Defs, ch5Defs, ch6Defs] = await Promise.all([
      this.assets.loadJson<I18nTable>('/data/i18n/en.json').catch(() => ({})),
      this.assets
        .loadJson<Record<string, ItemDefinition>>('/data/items/items.json')
        .catch(() => ({})),
      this.assets
        .loadJson<ObjectiveDefinition[]>('/data/objectives/prologue_apt.json')
        .catch(() => []),
      this.assets
        .loadJson<ObjectiveDefinition[]>('/data/objectives/prologue_bldg.json')
        .catch(() => []),
      this.assets
        .loadJson<ObjectiveDefinition[]>('/data/objectives/prologue_street.json')
        .catch(() => []),
      this.assets
        .loadJson<ObjectiveDefinition[]>('/data/objectives/ch2_evacuation.json')
        .catch(() => []),
      this.assets
        .loadJson<ObjectiveDefinition[]>('/data/objectives/ch3_first_contact.json')
        .catch(() => []),
      this.assets
        .loadJson<ObjectiveDefinition[]>('/data/objectives/ch4_discovery.json')
        .catch(() => []),
      this.assets
        .loadJson<ObjectiveDefinition[]>('/data/objectives/ch5_transformation.json')
        .catch(() => []),
      this.assets
        .loadJson<ObjectiveDefinition[]>('/data/objectives/ch6_truth.json')
        .catch(() => []),
      PhysicsWorld.ensureInitialized(),
    ]);
    this.menu.setLoadingProgress(0.55, 'Building Port Halcyon…');

    this.i18n = i18nData;
    this.aptObjectives = aptDefs;
    this.bldgObjectives = bldgDefs;
    this.streetObjectives = streetDefs;
    this.ch2Objectives = ch2Defs;
    this.ch3Objectives = ch3Defs;
    this.ch4Objectives = ch4Defs;
    this.ch5Objectives = ch5Defs;
    this.ch6Objectives = ch6Defs;
    this.inventory.loadCatalog(itemCatalog);
    this.objectives.setTranslator((k) => this.t(k, k));
    this.objectives.loadDefinitions(this.aptObjectives);

    this.physics = new PhysicsWorld(-20.0);
    this.interaction = new InteractionSystem(
      this.bus,
      this.physics,
      this.input
    );
    this.mountApartmentCell();
    if (!this.aptScene) throw new Error('Failed to create Apartment 4B cell');
    this.menu.setLoadingProgress(0.82, 'Preparing player & checkpoints…');

    this.player = new PlayerController(
      this.physics,
      this.input,
      this.settings,
      this.bus,
      this.aptScene.spawnPos,
      this.aptScene.spawnYaw
    );
    this.player.setFlashlightPredicate(() =>
      this.inventory.hasItem('flashlight')
    );
    this.renderer.setActiveCamera(this.player.camera);
    this.attachCameraToActiveScene();

    if (import.meta.env.DEV) {
      this.mountMinimalHud();
    }
    this.hud = new PlayerHud(
      this.uiRoot,
      this.bus,
      this.inventory,
      (k) => this.t(k, k),
      () => this.settings.current.subtitles,
      () => {
        this.audio.unlock();
        this.input.requestPointerLock();
      },
      () => {
        this.menu?.hideAll();
        this.input.requestPointerLock();
      }
    );

    // Check IndexedDB checkpoint silently so Main Menu can offer Continue!
    const restored = await this.loadCheckpoint(true);
    if (!restored) {
      this.objectives.evaluateFlags(this.narrative.getAllFlags());
    }
    this.menu.setHasSave(restored);
    this.menu.setUnlockedChapter(getUnlockedChapter());
    this.menu.setSaveSummaries(await this.saves.listSlots());

    if (import.meta.env.DEV) {
      const { DebugTools } = await import('@/debug/DebugTools');
      const tools = new DebugTools(this.uiRoot, this.bus, this.settings);
      this.debugDispose = () => tools.dispose();
    }

    this.menu.setLoadingProgress(1.0, 'Ready');
    this.setState('MENU');
    this.menu.showMainMenu();
    this.loop.start();
  }

  private ensureStarterGear(): void {
    if (!this.inventory.hasItem('flashlight')) this.inventory.addItem('flashlight', 1);
    if (!this.inventory.hasItem('phone')) this.inventory.addItem('phone', 1);
    if (!this.inventory.hasItem('apt_keys')) this.inventory.addItem('apt_keys', 1);
  }

  private attachCameraToActiveScene(): void {
    if (!this.player || !this.currentScene) return;
    this.player.camera.removeFromParent();
    this.currentScene.scene.add(this.player.camera);
  }

  private disposeAllScenes(): void {
    this.player?.camera.removeFromParent();
    this.aptScene?.dispose();
    this.aptScene = null;
    this.bldgScene?.dispose();
    this.bldgScene = null;
    this.streetScene?.dispose();
    this.streetScene = null;
    this.ch2Scene?.dispose();
    this.ch2Scene = null;
    this.ch3Scene?.dispose();
    this.ch3Scene = null;
    this.ch4Scene?.dispose();
    this.ch4Scene = null;
    this.ch5Scene?.dispose();
    this.ch5Scene = null;
    this.ch6Scene?.dispose();
    this.ch6Scene = null;
  }

  private mountApartmentCell(): void {
    if (!this.physics || !this.interaction) return;
    this.interaction.clear();
    this.disposeAllScenes();
    this.activeCellId = 'cell_apt_4b';
    this.objectives.loadDefinitions(this.aptObjectives);
    this.aptScene = new Apartment4BScene({
      assets: this.assets,
      physics: this.physics,
      interaction: this.interaction,
      inventory: this.inventory,
      narrative: this.narrative,
      audio: this.audio,
      bus: this.bus,
      initialPreset: this.settings.presetConfig,
      t: (k) => this.t(k, k),
      onAutoCheckpoint: (id) => {
        void this.saveCheckpoint(id);
      },
      onExitApartment: () => {
        this.transitionToBuilding();
      },
    });
    this.attachCameraToActiveScene();
  }

  private mountBuildingCell(): void {
    if (!this.physics || !this.interaction) return;
    this.interaction.clear();
    this.disposeAllScenes();
    this.activeCellId = 'cell_bldg_interior';
    this.objectives.loadDefinitions(this.bldgObjectives);
    this.bldgScene = new BuildingInteriorScene({
      assets: this.assets,
      physics: this.physics,
      interaction: this.interaction,
      inventory: this.inventory,
      narrative: this.narrative,
      audio: this.audio,
      bus: this.bus,
      initialPreset: this.settings.presetConfig,
      t: (k) => this.t(k, k),
      onAutoCheckpoint: (id) => {
        void this.saveCheckpoint(id);
      },
      onExitToStreet: () => {
        this.transitionToStreet();
      },
    });
    this.audio.setChopperActive(false);
    this.audio.setSirenWarble(false);
    this.audio.setSirensKilled(false);
    this.audio.setExteriorOpenness(0.18);
    this.audio.setTension(0.5);
    this.attachCameraToActiveScene();
  }

  private mountStreetCell(): void {
    if (!this.physics || !this.interaction) return;
    this.interaction.clear();
    this.disposeAllScenes();
    this.activeCellId = 'cell_alderwood_street';
    this.objectives.loadDefinitions(this.streetObjectives);
    this.streetScene = new AlderwoodStreetScene({
      assets: this.assets,
      physics: this.physics,
      narrative: this.narrative,
      audio: this.audio,
      bus: this.bus,
      initialPreset: this.settings.presetConfig,
      t: (k) => this.t(k, k),
      onAutoCheckpoint: (id) => {
        void this.saveCheckpoint(id);
      },
    });
    this.audio.setChopperActive(false);
    this.audio.setSirenWarble(false);
    this.audio.setSirensKilled(false);
    this.audio.setExteriorOpenness(1.0);
    this.audio.setTension(0.75);
    this.attachCameraToActiveScene();
  }

  private mountCh2Cell(): void {
    if (!this.physics || !this.interaction) return;
    this.interaction.clear();
    this.disposeAllScenes();
    this.activeCellId = 'cell_ch2_evacuation';
    this.objectives.loadDefinitions(this.ch2Objectives);
    this.ch2Scene = new Ch2EvacuationScene({
      assets: this.assets,
      physics: this.physics,
      interaction: this.interaction,
      inventory: this.inventory,
      narrative: this.narrative,
      audio: this.audio,
      bus: this.bus,
      initialPreset: this.settings.presetConfig,
      t: (k) => this.t(k, k),
      onAutoCheckpoint: (id) => {
        void this.saveCheckpoint(id);
      },
      onComplete: () => {
        this.transitionToCh3();
      },
    });
    this.audio.setSirensKilled(false);
    this.audio.setSirenWarble(false);
    this.audio.setExteriorOpenness(0.85);
    this.audio.setTension(0.58);
    this.attachCameraToActiveScene();
  }

  private applyPlayerDamage(amount: number): void {
    // Never hit the player while paused, reading a modal, on the menu, or on end cards.
    if (
      !this.input.isPointerLocked ||
      this.hud?.hasOpenModal ||
      this.endCardActive ||
      this.state !== 'PLAYING'
    ) {
      return;
    }
    this.playerHealth = Math.max(0, this.playerHealth - amount);
    this.bus.emit('player:healthChanged', { health: this.playerHealth, damaged: true });
    this.narrative.showSubtitle(this.t('sub.ch3_hit', 'Hit! Press [H] to heal.'), 2.8, 'DAN');
    if (this.playerHealth <= 0) {
      this.playerHealth = 100;
      this.bus.emit('player:healthChanged', { health: 100, damaged: false });
      this.narrative.showSubtitle('Respawned at chapter checkpoint.', 2.6, 'SYSTEM');
      const scene = this.currentScene;
      if (scene && this.player) {
        this.player.setTransform(scene.spawnPos, scene.spawnYaw, 0, false);
      }
    }
  }

  private mountCh3Cell(): void {
    if (!this.physics || !this.interaction) return;
    this.interaction.clear();
    this.disposeAllScenes();
    this.activeCellId = 'cell_ch3_first_contact';
    this.objectives.loadDefinitions(this.ch3Objectives);
    this.playerHealth = 100;
    this.bus.emit('player:healthChanged', { health: 100, damaged: false });
    this.ch3Scene = new Ch3FirstContactScene({
      assets: this.assets,
      physics: this.physics,
      interaction: this.interaction,
      inventory: this.inventory,
      narrative: this.narrative,
      audio: this.audio,
      bus: this.bus,
      initialPreset: this.settings.presetConfig,
      t: (k) => this.t(k, k),
      onAutoCheckpoint: (id) => {
        void this.saveCheckpoint(id);
      },
      onPlayerDamage: (amt) => this.applyPlayerDamage(amt),
      getPlayerState: () => ({
        crouched: this.player?.isCrouched ?? false,
        flashlightOn: this.player?.isFlashlightOn ?? false,
      }),
      onComplete: () => {
        this.transitionToCh4();
      },
    });
    this.audio.setSirensKilled(false);
    this.audio.setExteriorOpenness(0.3);
    this.audio.setTension(0.82);
    this.attachCameraToActiveScene();
  }

  private mountCh4Cell(): void {
    if (!this.physics || !this.interaction) return;
    this.interaction.clear();
    this.disposeAllScenes();
    this.activeCellId = 'cell_ch4_discovery';
    this.objectives.loadDefinitions(this.ch4Objectives);
    this.ch4Scene = new Ch4DiscoveryScene({
      assets: this.assets,
      physics: this.physics,
      interaction: this.interaction,
      narrative: this.narrative,
      audio: this.audio,
      bus: this.bus,
      initialPreset: this.settings.presetConfig,
      t: (k) => this.t(k, k),
      onAutoCheckpoint: (id) => {
        void this.saveCheckpoint(id);
      },
      onUnlockGraft: () => {
        this.abilities.unlock();
      },
      onComplete: () => {
        this.transitionToCh5();
      },
    });
    this.audio.setSirensKilled(false);
    this.audio.setExteriorOpenness(0.12);
    this.audio.setTension(0.62);
    this.attachCameraToActiveScene();
  }

  private mountCh5Cell(): void {
    if (!this.physics || !this.interaction) return;
    this.interaction.clear();
    this.disposeAllScenes();
    this.activeCellId = 'cell_ch5_transformation';
    this.objectives.loadDefinitions(this.ch5Objectives);
    this.abilities.unlock();
    this.playerHealth = 100;
    this.bus.emit('player:healthChanged', { health: 100, damaged: false });
    this.ch5Scene = new Ch5TransformationScene({
      assets: this.assets,
      physics: this.physics,
      interaction: this.interaction,
      inventory: this.inventory,
      narrative: this.narrative,
      abilities: this.abilities,
      audio: this.audio,
      bus: this.bus,
      initialPreset: this.settings.presetConfig,
      t: (k) => this.t(k, k),
      onAutoCheckpoint: (id) => {
        void this.saveCheckpoint(id);
      },
      onPlayerDamage: (amt) => this.applyPlayerDamage(amt),
      onComplete: () => {
        this.transitionToCh6();
      },
    });
    this.audio.setSirensKilled(false);
    this.audio.setExteriorOpenness(0.75);
    this.audio.setTension(0.86);
    this.attachCameraToActiveScene();
  }

  private mountCh6Cell(): void {
    if (!this.physics || !this.interaction) return;
    this.interaction.clear();
    this.disposeAllScenes();
    this.activeCellId = 'cell_ch6_truth';
    this.objectives.loadDefinitions(this.ch6Objectives);
    this.abilities.unlock();
    this.playerHealth = 100;
    this.bus.emit('player:healthChanged', { health: 100, damaged: false });
    this.ch6Scene = new Ch6TruthScene({
      assets: this.assets,
      physics: this.physics,
      interaction: this.interaction,
      narrative: this.narrative,
      abilities: this.abilities,
      audio: this.audio,
      bus: this.bus,
      initialPreset: this.settings.presetConfig,
      t: (k) => this.t(k, k),
      onAutoCheckpoint: (id) => {
        void this.saveCheckpoint(id);
      },
      onPlayerDamage: (amt) => this.applyPlayerDamage(amt),
      onOpenEndingChoice: () => {
        this.input.exitPointerLock();
        this.hud?.openEndingChoice();
      },
    });
    this.audio.setSirensKilled(false);
    this.audio.setExteriorOpenness(0.45);
    this.audio.setTension(0.95);
    this.attachCameraToActiveScene();
  }

  private transitionToCh6(): void {
    if (this.transitioning || this.activeCellId === 'cell_ch6_truth') return;
    this.menu?.setUnlockedChapter(unlockChapter(6));
    this.transitioning = true;
    this.bus.emit('wakeup:fade', { opacity: 1.0 });
    this.narrative.playSequence([
      {
        waitSec: 0.4,
        run: () => {
          this.mountCh6Cell();
          if (this.ch6Scene && this.player) {
            this.player.setTransform(this.ch6Scene.spawnPos, this.ch6Scene.spawnYaw, 0, false);
          }
          this.objectives.evaluateFlags(this.narrative.getAllFlags());
          void this.saveCheckpoint('ch6_start');
          this.bus.emit('wakeup:fade', { opacity: 0.0 });
          this.bus.emit('chapter:card', {
            eyebrow: 'CHAPTER 6 · 04:30 PM',
            title: 'THE TRUTH',
            subtitle: 'Evacuation Zone E-15 was never built to save the city.',
          });
          this.transitioning = false;
        },
      },
    ]);
  }

  private transitionToCh5(): void {
    if (this.transitioning || this.activeCellId === 'cell_ch5_transformation') return;
    this.menu?.setUnlockedChapter(unlockChapter(5));
    this.transitioning = true;
    this.bus.emit('wakeup:fade', { opacity: 1.0 });
    this.narrative.playSequence([
      {
        waitSec: 0.4,
        run: () => {
          this.mountCh5Cell();
          if (this.ch5Scene && this.player) {
            this.player.setTransform(this.ch5Scene.spawnPos, this.ch5Scene.spawnYaw, 0, false);
          }
          this.objectives.evaluateFlags(this.narrative.getAllFlags());
          void this.saveCheckpoint('ch5_start');
          this.bus.emit('wakeup:fade', { opacity: 0.0 });
          this.bus.emit('chapter:card', {
            eyebrow: 'CHAPTER 5 · 02:00 PM',
            title: 'THE TRANSFORMATION',
            subtitle: 'Every surge paints a target across Port Halcyon.',
          });
          this.transitioning = false;
        },
      },
    ]);
  }

  private transitionToCh4(): void {
    if (this.transitioning || this.activeCellId === 'cell_ch4_discovery') return;
    this.menu?.setUnlockedChapter(unlockChapter(4));
    this.transitioning = true;
    this.bus.emit('wakeup:fade', { opacity: 1.0 });
    this.narrative.playSequence([
      {
        waitSec: 0.4,
        run: () => {
          this.mountCh4Cell();
          if (this.ch4Scene && this.player) {
            this.player.setTransform(this.ch4Scene.spawnPos, this.ch4Scene.spawnYaw, 0, false);
          }
          this.objectives.evaluateFlags(this.narrative.getAllFlags());
          void this.saveCheckpoint('ch4_start');
          this.bus.emit('wakeup:fade', { opacity: 0.0 });
          this.bus.emit('chapter:card', {
            eyebrow: 'CHAPTER 4 · 12:40 PM',
            title: 'THE DISCOVERY',
            subtitle: 'Something older sleeps beneath Metro Line 3.',
          });
          this.transitioning = false;
        },
      },
    ]);
  }

  private transitionToCh3(): void {
    if (this.transitioning || this.activeCellId === 'cell_ch3_first_contact') return;
    this.menu?.setUnlockedChapter(unlockChapter(3));
    this.transitioning = true;
    this.bus.emit('wakeup:fade', { opacity: 1.0 });
    this.narrative.playSequence([
      {
        waitSec: 0.4,
        run: () => {
          this.mountCh3Cell();
          if (this.ch3Scene && this.player) {
            this.player.setTransform(this.ch3Scene.spawnPos, this.ch3Scene.spawnYaw, 0, false);
          }
          this.objectives.evaluateFlags(this.narrative.getAllFlags());
          void this.saveCheckpoint('ch3_start');
          this.bus.emit('wakeup:fade', { opacity: 0.0 });
          this.bus.emit('chapter:card', {
            eyebrow: 'CHAPTER 3 · 11:15 AM',
            title: 'FIRST CONTACT',
            subtitle: 'Stay low. They sweep everything that moves.',
          });
          this.transitioning = false;
        },
      },
    ]);
  }

  private transitionToCh2(): void {
    if (this.transitioning || this.activeCellId === 'cell_ch2_evacuation') return;
    this.menu?.setUnlockedChapter(unlockChapter(2));
    this.transitioning = true;
    this.bus.emit('wakeup:fade', { opacity: 1.0 });
    this.narrative.playSequence([
      {
        waitSec: 0.4,
        run: () => {
          this.mountCh2Cell();
          if (this.ch2Scene && this.player) {
            this.player.setTransform(this.ch2Scene.spawnPos, this.ch2Scene.spawnYaw, 0, false);
          }
          this.objectives.evaluateFlags(this.narrative.getAllFlags());
          void this.saveCheckpoint('ch2_start');
          this.bus.emit('wakeup:fade', { opacity: 0.0 });
          this.bus.emit('chapter:card', {
            eyebrow: 'CHAPTER 2 · 10:25 AM',
            title: 'THE EVACUATION',
            subtitle: 'Order fractures along Alderwood Avenue.',
          });
          this.transitioning = false;
        },
      },
    ]);
  }

  private transitionToStreet(): void {
    if (this.transitioning || this.activeCellId === 'cell_alderwood_street') return;
    this.transitioning = true;
    this.bus.emit('wakeup:fade', { opacity: 1.0 });

    this.narrative.playSequence([
      {
        waitSec: 0.4,
        run: () => {
          this.mountStreetCell();
          if (this.streetScene && this.player) {
            this.player.setTransform(
              this.streetScene.spawnPos,
              this.streetScene.spawnYaw,
              0,
              false
            );
          }
          this.objectives.evaluateFlags(this.narrative.getAllFlags());
          void this.saveCheckpoint('street_entered');
          this.bus.emit('wakeup:fade', { opacity: 0.0 });
          this.bus.emit('chapter:card', {
            eyebrow: 'CHAPTER 1 · 10:14 AM',
            title: 'ALDERWOOD AVENUE',
            subtitle: 'Evacuate northeast toward Zone E-15.',
          });
          this.transitioning = false;
        },
      },
    ]);
  }

  private transitionToBuilding(): void {
    if (this.transitioning || this.activeCellId === 'cell_bldg_interior') return;
    this.transitioning = true;
    this.bus.emit('wakeup:fade', { opacity: 1.0 });

    this.narrative.playSequence([
      {
        waitSec: 0.4,
        run: () => {
          this.mountBuildingCell();
          if (this.bldgScene && this.player) {
            this.player.setTransform(
              this.bldgScene.spawnPos,
              this.bldgScene.spawnYaw,
              0,
              false
            );
          }
          this.objectives.evaluateFlags(this.narrative.getAllFlags());
          void this.saveCheckpoint('bldg_corridor_enter');
          this.bus.emit('wakeup:fade', { opacity: 0.0 });
          this.bus.emit('chapter:card', {
            eyebrow: 'CHAPTER 1 · 10:10 AM',
            title: 'ALDERWOOD TERRACE',
            subtitle: 'Take the stairs. Avoid the elevators.',
          });
          this.transitioning = false;
        },
      },
    ]);
  }

  private handleGlobalShortcuts(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (this.menu?.isControlsOpen && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      this.menu.confirmControlsStart();
      return;
    }
    if (e.code === 'Escape' && this.menu?.closeSubModals()) {
      return;
    }
    if ((e.code === 'Tab' || e.code === 'KeyI') && this.startedPlaying && !this.endCardActive) {
      e.preventDefault();
      if (this.hud?.hasOpenModal) {
        this.bus.emit('inventory:toggle', {});
      } else {
        this.input.exitPointerLock();
        this.bus.emit('inventory:toggle', {});
      }
      return;
    }
    if (e.code === 'KeyE' && this.hud?.hasOpenModal) {
      this.bus.emit('note:close', {});
      return;
    }
    if (e.code === 'KeyE' && !this.hud?.hasOpenModal && this.input.isPointerLocked) {
      this.player?.triggerHandReach();
    }
    if (e.code === 'Escape' && this.hud?.hasOpenModal) {
      this.hud.closeModals();
      this.menu?.showPauseMenu();
      return;
    }
    if (e.code === 'KeyM') {
      this.bus.emit('audio:toggleMute', {});
      return;
    }
    if (e.code === 'KeyG' && this.ch3Scene && this.player) {
      const dir = this.player.camera.getWorldDirection(new THREE.Vector3());
      this.ch3Scene.throwDistraction(this.player.position, dir);
      return;
    }
    if (e.code === 'KeyQ' && this.abilities.isUnlocked) {
      this.abilities.togglePerception();
      this.audio.playSfx('flashlight_click');
      return;
    }
    if (e.code === 'KeyR' && this.abilities.isUnlocked && this.player) {
      const dir = this.player.camera.getWorldDirection(new THREE.Vector3());
      if (this.abilities.tryFirePulse(this.player.position, [dir.x, dir.y, dir.z])) {
        this.audio.playDirectivePulse();
        this.bus.emit('camera:shake', { intensity: 0.08, durationSec: 0.25 });
      }
      return;
    }
    if (e.code === 'KeyV' && this.abilities.isUnlocked) {
      this.abilities.setShield(true);
      return;
    }
    if (e.code === 'KeyH') {
      if (this.playerHealth < 100) {
        if (this.inventory.hasItem('trauma_kit')) {
          this.inventory.removeItem('trauma_kit', 1);
          this.playerHealth = Math.min(100, this.playerHealth + 80);
          this.bus.emit('player:healthChanged', { health: this.playerHealth, damaged: false });
          this.bus.emit('save:toast', { text: 'Used Trauma Medkit (+80 HP)' });
          this.audio.playSfx('pickup');
        } else if (this.inventory.hasItem('gauze')) {
          this.inventory.removeItem('gauze', 1);
          this.playerHealth = Math.min(100, this.playerHealth + 35);
          this.bus.emit('player:healthChanged', { health: this.playerHealth, damaged: false });
          this.bus.emit('save:toast', { text: 'Used Sterile Gauze (+35 HP)' });
          this.audio.playSfx('pickup');
        }
      }
      return;
    }
    if (e.code === 'F5') {
      e.preventDefault();
      void this.saveCheckpoint('manual_f5');
      return;
    }
    if (e.code === 'F9') {
      e.preventDefault();
      void this.loadCheckpoint();
    }
  }

  private buildSnapshot(checkpointId: string): SaveSnapshot | null {
    if (!this.player || !this.interaction) return null;
    const angles = this.player.getLookAngles();
    const inv = this.inventory.toSnapshot();
    return {
      schemaVersion: SAVE_SCHEMA_VERSION,
      slotId: AUTOSAVE_SLOT_ID,
      savedAtIso: new Date().toISOString(),
      chapterId: 'prologue_ch1',
      cellId: this.activeCellId,
      checkpointId,
      playtimeSeconds: Math.round(this.playtimeSec),
      player: {
        position: this.player.position,
        yaw: angles.yaw,
        pitch: angles.pitch,
        crouched: this.player.isCrouched,
        health: 100,
        stamina: this.player.stamina,
        flashlightOn: this.player.isFlashlightOn,
        flashlightBattery: 100,
      },
      inventory: inv.inventory,
      keyring: inv.keyring,
      flags: this.narrative.getAllFlags(),
      objectives: this.objectives.toSnapshot(),
      entityStates: this.interaction.captureStates(),
    };
  }

  private async saveCheckpoint(checkpointId: string): Promise<void> {
    const snap = this.buildSnapshot(checkpointId);
    if (!snap) return;
    try {
      await this.saves.save(snap);
      this.bus.emit('save:toast', { text: this.t('status.saved', 'Checkpoint saved') });
    } catch {
      // Ignore storage errors silently in restricted private browsing sessions.
    }
  }

  private async handleSaveSlotAction(
    action: 'save' | 'load' | 'delete' | 'export' | 'import',
    slotId: string,
    json?: string
  ): Promise<void> {
    if (action === 'save') {
      const snap = this.buildSnapshot(slotId);
      if (!snap) return;
      snap.slotId = slotId;
      await this.saves.save(snap);
      this.menu?.setSaveSummaries(await this.saves.listSlots());
      this.bus.emit('save:toast', { text: `Saved to ${slotId.replace('_', ' ').toUpperCase()}` });
    } else if (action === 'load') {
      const ok = await this.loadCheckpoint(false, slotId);
      if (ok) {
        this.startedPlaying = true;
        this.endCardActive = false;
        this.menu?.hideAll();
        this.input.requestPointerLock();
      }
    } else if (action === 'delete') {
      await this.saves.delete(slotId).catch(() => undefined);
      this.menu?.setSaveSummaries(await this.saves.listSlots());
      this.bus.emit('save:toast', { text: `Deleted ${slotId.replace('_', ' ').toUpperCase()}` });
    } else if (action === 'export') {
      const snap = (await this.saves.load(slotId)) ?? this.buildSnapshot('export');
      if (!snap) return;
      const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `evacuation15-${snap.cellId}.json`;
      a.click();
      URL.revokeObjectURL(url);
      this.bus.emit('save:toast', { text: 'Save exported (.json)' });
    } else if (action === 'import' && json) {
      const parsed = parseImportedSaveJson(json);
      if (!parsed) {
        this.bus.emit('save:toast', { text: 'Invalid save file format' });
        return;
      }
      parsed.slotId = slotId;
      await this.saves.save(parsed);
      this.menu?.setSaveSummaries(await this.saves.listSlots());
      await this.loadCheckpoint(false, slotId);
      this.startedPlaying = true;
      this.endCardActive = false;
      this.menu?.hideAll();
      this.input.requestPointerLock();
    }
  }

  private async loadCheckpoint(silentIfMissing = false, slotId = AUTOSAVE_SLOT_ID): Promise<boolean> {
    const snap = await this.saves.load(slotId);
    if (!snap || !this.player || !this.interaction) {
      if (!silentIfMissing) {
        this.bus.emit('save:toast', { text: 'No saved checkpoint found' });
      }
      return false;
    }

    if (snap.cellId === 'cell_ch6_truth' && this.activeCellId !== 'cell_ch6_truth') {
      this.mountCh6Cell();
    } else if (snap.cellId === 'cell_ch5_transformation' && this.activeCellId !== 'cell_ch5_transformation') {
      this.mountCh5Cell();
    } else if (snap.cellId === 'cell_ch4_discovery' && this.activeCellId !== 'cell_ch4_discovery') {
      this.mountCh4Cell();
    } else if (snap.cellId === 'cell_ch3_first_contact' && this.activeCellId !== 'cell_ch3_first_contact') {
      this.mountCh3Cell();
    } else if (snap.cellId === 'cell_ch2_evacuation' && this.activeCellId !== 'cell_ch2_evacuation') {
      this.mountCh2Cell();
    } else if (snap.cellId === 'cell_alderwood_street' && this.activeCellId !== 'cell_alderwood_street') {
      this.mountStreetCell();
    } else if (snap.cellId === 'cell_bldg_interior' && this.activeCellId !== 'cell_bldg_interior') {
      this.mountBuildingCell();
    } else if (snap.cellId === 'cell_apt_4b' && this.activeCellId !== 'cell_apt_4b') {
      this.mountApartmentCell();
    }

    this.playtimeSec = snap.playtimeSeconds;
    this.inventory.restoreSnapshot(snap.inventory, snap.keyring);
    this.interaction.applyStates(snap.entityStates);
    this.narrative.restoreFlags(snap.flags);
    this.currentScene?.syncFromFlags();
    this.objectives.restoreSnapshot(
      snap.objectives.active,
      snap.objectives.completed
    );
    let restorePos = snap.player.position;
    let restoreYaw = snap.player.yaw;
    let restorePitch = snap.player.pitch;
    // Rescue any existing save trapped outside Chapter 6's old southern wall (radius around 0, -4).
    if (
      snap.cellId === 'cell_ch6_truth' &&
      this.ch6Scene &&
      Math.hypot(restorePos[0], restorePos[2] + 4) > 21.0
    ) {
      restorePos = this.ch6Scene.spawnPos;
      restoreYaw = this.ch6Scene.spawnYaw;
      restorePitch = 0;
    }
    this.player.setTransform(
      restorePos,
      restoreYaw,
      restorePitch,
      snap.player.crouched
    );
    this.player.setFlashlightState(snap.player.flashlightOn);
    this.bus.emit('save:toast', {
      text: this.t('status.loaded', 'Checkpoint restored'),
    });
    return true;
  }

  private async clearCheckpointAndReset(playWakeUp = true): Promise<void> {
    await this.saves.delete(AUTOSAVE_SLOT_ID).catch(() => undefined);
    this.playtimeSec = 0;
    this.playerHealth = 100;
    this.bus.emit('player:healthChanged', { health: 100, damaged: false });
    this.abilities.reset();
    this.inventory.reset();
    if (this.activeCellId !== 'cell_apt_4b') {
      this.mountApartmentCell();
    }
    this.interaction?.resetAll();
    this.narrative.reset();
    this.aptScene?.resetSceneFlags();
    this.player?.setFlashlightState(false);
    this.player?.respawn(this.aptScene?.spawnPos, this.aptScene?.spawnYaw);
    this.audio.setExteriorOpenness(0.0);
    this.audio.setChopperActive(false);
    this.audio.setSirenWarble(false);
    this.audio.setSirensKilled(false);
    this.audio.setTension(0.2);
    if (playWakeUp) {
      this.playWakeUpSequence();
      this.bus.emit('save:toast', { text: 'Save cleared — reset complete' });
    } else {
      this.bus.emit('wakeup:fade', { opacity: 0.0 });
    }
  }

  private playWakeUpSequence(): void {
    this.bus.emit('wakeup:fade', { opacity: 1.0 });
    this.narrative.playSequence([
      {
        waitSec: 0.45,
        run: () => {
          this.bus.emit('wakeup:fade', { opacity: 0.45 });
          this.narrative.showSubtitle(
            this.t('sub.wake_1', '10:00 AM… Are those civil-defense sirens?'),
            2.6,
            'DAN'
          );
        },
      },
      {
        waitSec: 1.4,
        run: () => {
          this.bus.emit('wakeup:fade', { opacity: 0.0 });
        },
      },
      {
        waitSec: 1.5,
        run: () => {
          this.narrative.showSubtitle(
            this.t('sub.wake_2', "Sounds like it's coming from Alderwood Ave."),
            3.0,
            'DAN'
          );
          this.narrative.setFlag('prologue.woke_up', true);
        },
      },
    ]);
  }

  private handleFixedUpdate(fixedDt: number): void {
    if (this.currentScene && this.player) {
      if (this.currentScene === this.ch5Scene && this.ch5Scene) {
        const dir = this.player.camera.getWorldDirection(new THREE.Vector3());
        this.ch5Scene.fixedUpdate(fixedDt, this.player.position, this.player.camera.position, dir);
      } else {
        this.currentScene.fixedUpdate(fixedDt, this.player.position);
      }
    }
    const active = this.input.isPointerLocked && !this.hud?.hasOpenModal;
    if (active) {
      this.playtimeSec += fixedDt;
      this.player?.fixedUpdate(fixedDt);
    }
    this.physics?.step(fixedDt);
    if (this.showColliders && this.currentScene && this.physics) {
      this.physics.syncDebugWireframe(this.currentScene.scene, true);
    }
  }

  private handleUpdate(dt: number): void {
    const active =
      this.input.isPointerLocked &&
      !this.hud?.hasOpenModal &&
      !this.menu?.isBlocking;
    this.audio.update(dt);
    this.narrative.update(dt);
    this.abilities.update(dt);
    if (active) {
      this.player?.update(dt);
    } else if (this.state === 'MENU' && this.player) {
      // Gentle atmospheric menu backdrop sway overlooking Apt 4B / balcony glow.
      this.menuCamTime += dt;
      this.player.camera.position.set(
        -1.2 + Math.sin(this.menuCamTime * 0.22) * 0.45,
        1.68 + Math.sin(this.menuCamTime * 0.4) * 0.04,
        -0.4
      );
      this.player.camera.lookAt(1.6, 1.3, -4.6);
    }
    if (this.player && this.interaction) {
      this.player.setViewmodelVisible(this.state !== 'MENU' && !this.endCardActive);
      this.interaction.update(dt, this.player.camera, active);
      this.hud?.updateCompass(
        this.player.getLookAngles().yaw,
        this.startedPlaying && !this.endCardActive && !this.hud.hasOpenModal && !this.menu?.isBlocking,
        this.player.position,
        this.currentScene === this.aptScene && this.aptScene
          ? this.aptScene.getCompassWaypoints()
          : []
      );
    }
    this.input.endFrame();
  }

  private handleRender(): void {
    if (!this.currentScene || !this.player) return;
    this.renderer.render(this.currentScene.scene, this.player.camera);
  }

  private emitTelemetry(stats: {
    fps: number;
    avgFrameMs: number;
    p95FrameMs: number;
    updateMs: number;
  }): void {
    const mem = this.renderer.getStats();
    const perfWithMem = performance as Performance & {
      memory?: { usedJSHeapSize: number };
    };
    const jsHeapMb = perfWithMem.memory
      ? perfWithMem.memory.usedJSHeapSize / (1024 * 1024)
      : null;

    this.bus.emit('debug:telemetry', {
      fps: stats.fps,
      frameTimeMs: stats.avgFrameMs,
      frameTimeP95Ms: stats.p95FrameMs,
      updateTimeMs: stats.updateMs,
      drawCalls: mem.drawCalls,
      triangles: mem.triangles,
      geometries: mem.geometries,
      textures: mem.textures,
      jsHeapMb,
      pixelRatio: mem.pixelRatio,
      renderWidth: mem.renderWidth,
      renderHeight: mem.renderHeight,
      appState: this.state,
      quality: this.settings.current.quality,
      player: this.player
        ? {
            position: this.player.position,
            speed: this.player.speed,
            grounded: this.player.isGrounded,
            crouched: this.player.isCrouched,
            sprinting: this.player.isSprinting,
            stamina: this.player.stamina,
            surface: this.player.surface,
            pointerLocked: this.input.isPointerLocked,
            colliderDebug: this.showColliders,
          }
        : undefined,
    });
  }

  private setState(next: AppState): void {
    if (this.state === next) return;
    const prev = this.state;
    this.state = next;
    this.bus.emit('app:stateChanged', { prev, next });
  }

  private t(key: string, fallback: string): string {
    return this.i18n[key] ?? fallback;
  }

  private mountMinimalHud(): void {
    const shell = document.createElement('header');
    shell.className = 'm1-banner';
    shell.innerHTML = `
      <div class="m1-brand">
        <span class="m1-dot" aria-hidden="true"></span>
        <span>${this.t('meta.title', 'EVACUATION 15')}</span>
      </div>
      <p class="m1-subtitle">${this.t(
        'meta.milestone',
        'Milestone 6 — Alderwood Ave & Directive Cliffhanger'
      )}</p>
    `;
    this.uiRoot.appendChild(shell);
    this.shellEl = shell;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onGlobalKeyBound);
    window.removeEventListener('keyup', this.onGlobalKeyUpBound);
    window.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    this.renderer.canvas.removeEventListener('contextmenu', this.onContextMenuBound);
    this.loop.stop();
    this.narrative.cancelAllSequences();
    this.interaction?.clear();
    this.debugDispose?.();
    this.menu?.dispose();
    this.hud?.dispose();
    this.shellEl?.remove();
    for (const unsub of this.unsubs) unsub();
    this.player?.dispose();
    this.disposeAllScenes();
    this.physics?.dispose();
    this.audio.dispose();
    this.input.dispose();
    this.renderer.dispose();
    this.assets.dispose();
    this.bus.clear();
  }
}
