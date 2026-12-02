/** Transport allowlist for the authenticated Ancients laboratory.
 * HTTP and SQLite share exact field names, but retain their own actor,
 * revision, idempotency, membership and transaction checks. The reducer
 * remains the only authority for game semantics.
 */
export const ANCIENTS_LAB_COMMAND_FIELDS=Object.freeze({
  PLAY_SECTION_CARD:['cardInstanceId'],
  ASSIGN_SECTION_ORDERS:['unitIds','leaderIds'],
  REVISE_SECTION_ORDERS_LAB:[],
  REVISE_SECTION_MOVEMENT_LAB:[],
  PROPOSE_SECTION_DICE_MODE_LAB:['mode'],
  REVIEW_SECTION_DICE_MODE_LAB:['accept'],
  ASSIGN_SECTION_RALLY_LAB:['allocations'],
  DEPLOY_SCENARIO_RESERVE:['section','placements','leaderUnitId'],
  EXIT_SCENARIO_UNIT:['unitId','path'],
  MOVE_SECTION_FOOT_PATH_V2:['unitId','path'],
  MOVE_SECTION_MOUNTED_PATH_V1:['unitId','path'],
  MOVE_SECTION_LEADER_PATH_V1:['leaderId','path'],
  FINISH_SECTION_MOVEMENT_LAB:[],
  PREPARE_SECTION_RANGED_LAB:['attackerId','targetId'],
  PREPARE_SECTION_CLOSE_LAB:['attackerId','targetId'],
  DECLINE_SECTION_BATTLE_BACK_LAB:[],
  ACCEPT_SECTION_BATTLE_BACK_LAB:[],
  ACCEPT_SECTION_FIRST_STRIKE_LAB:[],
  DECLINE_SECTION_FIRST_STRIKE_LAB:[],
  CHOOSE_SECTION_MOMENTUM_LAB:['path'],
  DECLINE_SECTION_BONUS_CLOSE_LAB:[],
  CHOOSE_SECTION_UNIT_EVADE_LAB:['path'],
  CANCEL_SECTION_RANGED_LAB:[],
  ROLL_SECTION_RANGED_DIGITAL_LAB:[],
  DECLARE_SECTION_RANGED_PHYSICAL_LAB:['faces'],
  CHOOSE_SECTION_ELEPHANT_RED_LAB:['ignore'],
  REVIEW_SECTION_RANGED_PHYSICAL_LAB:['accept'],
  FINALIZE_SECTION_RANGED_LAB:[],
  ARCHIVE_SECTION_RANGED_LAB:[],
  RETRY_SECTION_PHYSICAL_LAB:[],
  ROLL_SECTION_LEADER_CASUALTY_LAB:[],
  DECLARE_SECTION_LEADER_PHYSICAL_LAB:['faces'],
  REVIEW_SECTION_LEADER_PHYSICAL_LAB:['accept'],
  RETRY_SECTION_LEADER_PHYSICAL_LAB:[],
  EVADE_SECTION_LEADER_LAB:['path','exit'],
  CHOOSE_SECTION_MORALE_LAB:['ignored'],
  RETREAT_SECTION_UNIT_LAB:['path'],
  ROLL_SECTION_ELEPHANT_RAMPAGE_LAB:['unitId'],
  EVADE_SECTION_RAMPAGE_LEADER_LAB:['path','exit'],
  END_EXPERIMENTAL_TURN:[]
});
// Freeze nested arrays as well, so an adapter cannot extend the contract.
for(const fields of Object.values(ANCIENTS_LAB_COMMAND_FIELDS))Object.freeze(fields);
