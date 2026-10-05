export default function SystemStatus() {
  return (
    <section className="statusGrid">

      <div className="statusCard">
        <span className="statusDot" />
        <div>
          <strong>Core</strong>
          <span>Running</span>
        </div>
      </div>

      <div className="statusCard">
        <span className="statusDot" />
        <div>
          <strong>Docker</strong>
          <span>Running</span>
        </div>
      </div>

      <div className="statusCard">
        <span className="statusDot" />
        <div>
          <strong>Nginx</strong>
          <span>Running</span>
        </div>
      </div>

      <div className="statusCard">
        <span className="statusDot" />
        <div>
          <strong>MariaDB</strong>
          <span>Running</span>
        </div>
      </div>

    </section>
  );
}
