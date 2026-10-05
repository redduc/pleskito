"use client";

import { useState } from "react";

export default function NewApplication() {

  const [open, setOpen] = useState(false);

  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");

  const [creating, setCreating] = useState(false);


  async function createApplication() {

    setCreating(true);

    try {

      const response = await fetch("/api/apps", {

        method: "POST",

        headers: {
          "Content-Type": "application/json"
        },

        body: JSON.stringify({
          name,
          domain
        })
      });


      if (!response.ok) {
        alert("Application could not be created");
        return;
      }


      setOpen(false);

      window.location.reload();

    } finally {

      setCreating(false);

    }
  }


  if (!open) {

    return (
      <button
        className="primaryButton"
        onClick={() => setOpen(true)}
      >
        + New Application
      </button>
    );
  }


  return (
    <div className="modalBackdrop">

      <div className="modal">

        <h2>New Application</h2>

        <label>
          Name

          <input
            value={name}
            onChange={event =>
              setName(event.target.value)
            }
            placeholder="my-app"
          />
        </label>


        <label>
          Domain

          <input
            value={domain}
            onChange={event =>
              setDomain(event.target.value)
            }
            placeholder="app.example.com"
          />
        </label>


        <div className="modalActions">

          <button
            onClick={() => setOpen(false)}
          >
            Cancel
          </button>

          <button
            className="primaryButton"
            disabled={creating}
            onClick={createApplication}
          >
            {creating ? "Creating…" : "Create"}
          </button>

        </div>

      </div>

    </div>
  );
}
