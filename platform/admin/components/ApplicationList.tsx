"use client";

import { useEffect, useState } from "react";

type Application = {
  name: string;
  domain: string;
  image: string;
  state: string;
  status: string;
  port?: number;
};

export default function ApplicationList() {

  const [apps, setApps] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);

  async function loadApps() {

    try {
      const response = await fetch("/api/apps", {
        cache: "no-store"
      });

      const data = await response.json();

      setApps(data);

    } finally {
      setLoading(false);
    }
  }


  async function action(
    name: string,
    action: "start" | "stop" | "restart"
  ) {

    await fetch(`/api/apps/${name}/${action}`, {
      method: "POST"
    });

    await loadApps();
  }


  useEffect(() => {
    loadApps();
  }, []);


  if (loading) {
    return <div className="empty">Loading applications…</div>;
  }


  if (apps.length === 0) {
    return (
      <div className="empty">
        No applications deployed yet.
      </div>
    );
  }


  return (
    <div className="applicationList">

      {apps.map(app => (

        <article
          className="applicationCard"
          key={app.name}
        >

          <div className="applicationMain">

            <div className="applicationIcon">
              {app.name.substring(0, 1).toUpperCase()}
            </div>

            <div>
              <h3>{app.name}</h3>

              <a
                href={`https://${app.domain}`}
                target="_blank"
              >
                {app.domain}
              </a>

              <div className="imageName">
                {app.image}
              </div>
            </div>

          </div>


          <div className="applicationState">

            <span
              className={
                app.state === "running"
                  ? "statusDot"
                  : "statusDot stopped"
              }
            />

            {app.state}

          </div>


          <div className="applicationActions">

            <button
              onClick={() =>
                action(app.name, "start")
              }
            >
              Start
            </button>

            <button
              onClick={() =>
                action(app.name, "restart")
              }
            >
              Restart
            </button>

            <button
              onClick={() =>
                action(app.name, "stop")
              }
            >
              Stop
            </button>

          </div>

        </article>

      ))}

    </div>
  );
}
