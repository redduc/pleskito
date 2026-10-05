import ApplicationList from "@/components/ApplicationList";
import NewApplication from "@/components/NewApplication";
import SystemStatus from "@/components/SystemStatus";

export default function Home() {
  return (
    <main>
      <header>
        <div>
          <div className="logo">P</div>

          <div>
            <h1>Pleskito</h1>
            <p>Simple Docker Hosting</p>
          </div>
        </div>

        <span className="version">v0.1</span>
      </header>

      <section className="content">
        <div className="titleRow">
          <div>
            <h2>Dashboard</h2>
            <p>Your server at a glance.</p>
          </div>

          <NewApplication />
        </div>

        <SystemStatus />

        <div className="sectionTitle">
          <h2>Applications</h2>
        </div>

        <ApplicationList />
      </section>
    </main>
  );
}
