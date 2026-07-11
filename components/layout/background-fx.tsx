export function BackgroundFx() {
  return (
    <div className="background-fx" aria-hidden="true">
      <div className="background-grid" />
      <div className="background-heat background-heat-left" />
      <div className="background-heat background-heat-right" />
      <div className="background-score-lines">
        <i />
        <i />
        <i />
      </div>
      <div className="background-grain" />
    </div>
  );
}
