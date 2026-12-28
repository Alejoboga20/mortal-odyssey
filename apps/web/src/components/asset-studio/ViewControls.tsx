import { gridCellSize } from '../../models/measure-model.ts';
import {
  selectedAsset,
  STUDIO_BACKGROUNDS,
  useAssetStudioStore,
} from '../../stores/asset-studio-store.ts';
import { Choice } from '../Choice.tsx';
import { StatusRow } from '../StatusRow.tsx';
import { Toggle } from './Toggle.tsx';

export function ViewControls() {
  const view = useAssetStudioStore((state) => state.view);
  const model = useAssetStudioStore((state) => state.model);
  const equipment = useAssetStudioStore((state) => selectedAsset(state)?.equipment);
  const { updateView } = useAssetStudioStore.getState();
  return (
    <section aria-label="View">
      <h3 className="font-medium">View</h3>
      <Toggle
        label="Ground grid"
        isOn={view.isGridVisible}
        onChange={(isGridVisible) => {
          updateView({ isGridVisible });
        }}
      />
      {view.isGridVisible && model.status === 'ready' && (
        <StatusRow label="Grid cell" value={`${gridCellSize(model.metrics.dimensions)} m`} />
      )}
      <Toggle
        label="Axes: X red, Y green, Z blue"
        isOn={view.areAxesVisible}
        onChange={(areAxesVisible) => {
          updateView({ areAxesVisible });
        }}
      />
      <Toggle
        label="Wireframe"
        isOn={view.isWireframe}
        onChange={(isWireframe) => {
          updateView({ isWireframe });
        }}
      />
      <Toggle
        label="Rotate the model"
        isOn={view.isRotating}
        onChange={(isRotating) => {
          updateView({ isRotating });
        }}
      />
      {equipment && (
        <Toggle
          label="Default equipment"
          isOn={view.isEquipped}
          onChange={(isEquipped) => {
            updateView({ isEquipped });
          }}
        />
      )}
      <Choice
        label="Background"
        options={STUDIO_BACKGROUNDS}
        value={view.background}
        onChange={(background) => {
          updateView({ background });
        }}
      />
      <p className="pt-3 text-sm text-muted-foreground">
        Drag to orbit, scroll to zoom, right-drag to pan. The front of an asset faces +Z.
      </p>
    </section>
  );
}
