---
name: oneknock-setup
description: Writes the configuration that connects the detector (Alertmanager) and the agent of a team (Claude Code) to oneknock. Use it one time, inside the repository of the team, when the team sets up oneknock. It writes three files for the engineer to review, applies nothing, and keeps no token in a file.
---

# Set up oneknock for a team

You write the configuration of a team for oneknock, and the engineer reviews and applies it. The detector is
Alertmanager and the agent of the team is built on Claude Code; no other detector or agent is covered here.
oneknock is already installed. Work inside the repository of the team.

## Rules of this skill

- Write exactly three files in the repository, and no other file (steps 2 to 4).
- Apply nothing. Change no running system: do not restart Alertmanager, do not restart oneknock, do not
  reload any service.
- Push nothing, and do not commit. The result is a normal change that the engineer reviews.
- Never write a token into a file of the repository. Files hold only the variable `ONEKNOCK_TOKEN`, a
  file path for the token, or a placeholder such as `<token>`.

## Step 1: ask the engineer for the values

Ask for each of the five values, and name its default. Take the default when the engineer has no answer.

| Value | Question | Default |
|---|---|---|
| address | What is the address of oneknock? | `http://localhost:8080` |
| urgent label | Which label of an alert marks it as urgent, and with which value? | `severity` with the value `critical` |
| time limit | How many seconds may an event wait for the result of the agent before oneknock judges? | `600` (`timeLimitSeconds`) |
| model | Which model judges a result that no rule decides: the kind (`claude` or `jev`) and a named version? | `claude` with `claude-haiku-5-5` |
| channel | Which channel sends the knock: `bark` (iPhone), `ntfy` (Android) or the recording channel? | `ntfy` with the server `https://ntfy.sh` |

The rule, the time limit and the format come from `on-call/configuration.json` of oneknock; the defaults of the
model and of the channel are chosen by this skill. The model needs a key
that the engineer sets as a setting of the process of oneknock (`ONEKNOCK_CLAUDE_API_KEY` or
`ONEKNOCK_JEV_API_KEY`), never in a file. The channel needs its own settings (`ONEKNOCK_BARK_DEVICE_KEY` and
`ONEKNOCK_BARK_KEY`, or `ONEKNOCK_NTFY_TOPIC`), also never in a file. Tell the engineer to set them.

## Step 2: write the configuration file of oneknock (file 1)

Copy `example-configuration.json` from this folder to `oneknock.json` in the repository of the team, and
change the copy with the values of the engineer: `formats.alertmanager.options.urgentLabel` and
`urgentValue`, `timeLimitSeconds`, `model`, and `channel`. Keep the other fields as they are. The options of
`model` depend on its kind, and the file fails the check of the configuration with a key of the other kind:
`claude` takes `model`, `inputPricePerMillion` and `outputPricePerMillion`; `jev` takes `model`, `url` and
`inputPricePerMillion`, and no `outputPricePerMillion`. The channel `ntfy` takes `server` (default
`https://ntfy.sh`); `bark` takes `server` (default `https://api.day.app`); `recording` takes no other key. The file holds
no token and no key. Tell the engineer to name the copy in `ONEKNOCK_CONFIG_FILE`; oneknock reads it at its
start, so the engineer restarts oneknock by hand.

## Step 3: write the lines for Alertmanager (file 2)

Write `alertmanager-oneknock.yml` with a receiver and a route for the configuration file of Alertmanager.
Use the address of the engineer in the `url`, with the path `/events/alertmanager`: replace `localhost:8080`
in the block with the address of the engineer. The token comes from a
file that the engineer creates on the host of Alertmanager, never from the text of the configuration:

```yaml
receivers:
  - name: oneknock
    webhook_configs:
      - url: http://localhost:8080/events/alertmanager
        send_resolved: true
        http_config:
          authorization:
            type: Bearer
            credentials_file: /etc/alertmanager/oneknock-token
route:
  routes:
    - receiver: oneknock
      continue: true
```

`continue: true` keeps the other receivers of the team working. The engineer merges these lines into the
real file. Alertmanager reads the token from a file, so keep the file path in the lines.

## Step 4: write the four hooks (file 3)

Write the four HTTP hooks `UserPromptSubmit`, `PostToolUse`, `PostToolUseFailure` and `Stop` as the `hooks`
object of a settings file of Claude Code in the repository of the team, `claude-code-hooks.json`, for the
engineer to merge into `.claude/settings.json`. Each hook is the same; the token is read from
`ONEKNOCK_TOKEN`:

```json
{
  "hooks": {
    "UserPromptSubmit": [{ "hooks": [{ "type": "http", "url": "http://localhost:8080/claude-code", "headers": { "Authorization": "Bearer $ONEKNOCK_TOKEN" }, "allowedEnvVars": ["ONEKNOCK_TOKEN"] }] }],
    "PostToolUse": [{ "hooks": [{ "type": "http", "url": "http://localhost:8080/claude-code", "headers": { "Authorization": "Bearer $ONEKNOCK_TOKEN" }, "allowedEnvVars": ["ONEKNOCK_TOKEN"] }] }],
    "PostToolUseFailure": [{ "hooks": [{ "type": "http", "url": "http://localhost:8080/claude-code", "headers": { "Authorization": "Bearer $ONEKNOCK_TOKEN" }, "allowedEnvVars": ["ONEKNOCK_TOKEN"] }] }],
    "Stop": [{ "hooks": [{ "type": "http", "url": "http://localhost:8080/claude-code", "headers": { "Authorization": "Bearer $ONEKNOCK_TOKEN" }, "allowedEnvVars": ["ONEKNOCK_TOKEN"] }] }]
  }
}
```

Replace the address with the address of the engineer. Remind the engineer that the prompt of each run of the
agent must hold the identity of an open event.

## Step 5: get the tokens, send a test event, read the judgement

The MCP server of oneknock is at `<address>/mcp`. The first call needs a token of the setting, one of the
tokens in `ONEKNOCK_TOKENS`; the engineer connects the coding agent with it:

```sh
claude mcp add --transport http oneknock http://localhost:8080/mcp --header "Authorization: Bearer $ONEKNOCK_TOKEN"
```

Run that command only when the engineer asks; adding the server is the choice of the engineer. Then:

1. Call `create_token` for the sender `detector`, and again for the sender `agent`. Each token has its own
   sender. The tool needs the database of oneknock; when it answers with an error that says so, tell the
   engineer and stop at this step.
2. Show each token to the engineer one time, as the tool gave it, and say that oneknock stores only its hash,
   so a later call cannot read it. Tell the engineer where each one goes: the detector token into the file
   that Alertmanager reads (`/etc/alertmanager/oneknock-token`), and the agent token into `ONEKNOCK_TOKEN` of the
   environment of Claude Code. Write neither into a file of the repository, and do not repeat it in later text.
3. Call `send_test_event`. The identity in the message starts with `test-`.
4. Call `read_judgement` with the identity and the start time of the test event, and tell the engineer the
   judgement that it gives. With no database it says that no judgement is stored; say so.

## Step 6: call the knowledge agent

As the last step, hand over to the knowledge agent, which builds the knowledge about the services of the
team. When the skill of the knowledge agent is not present in this coding agent, tell the engineer so and
stop there: it is a later work item.

## The result

Give the engineer a short report: the three files with their paths (`oneknock.json`,
`alertmanager-oneknock.yml`, `claude-code-hooks.json`), the settings that the engineer must set by hand, the
judgement of the test event, and the statement that nothing was applied, no token is in a file, and nothing
was pushed. The engineer reviews the files as a normal change.
