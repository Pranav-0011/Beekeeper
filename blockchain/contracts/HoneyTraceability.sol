// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title HoneyTraceability
 * @dev Ethereum Sepolia smart contract for tamper-proof honey batch provenance.
 * Stores canonical SHA-256 batch hashes, authorized registrant/beekeeper wallet attribution,
 * immutable timestamps, and verifiable supply-chain lifecycle events.
 */
contract HoneyTraceability {
    address public admin;

    // Authorized accounts allowed to register batches and record supply-chain events
    mapping(address => bool) public authorizedRegistrants;

    struct BatchEvent {
        string eventType;     // Harvested, Processed, Quality Tested, Packaged, Dispatched
        string description;
        address actor;
        string actorName;
        string location;
        uint256 timestamp;
        string metadataHash;
    }

    struct HoneyBatch {
        string batchId;
        string recordHash;        // SHA-256 canonical digest of the batch data
        address beekeeperWallet;  // Beekeeper wallet address or authorized registrant
        address registeredBy;     // Msg.sender who submitted the registration tx
        string beekeeperName;
        string apiaryId;
        string honeyVariety;
        uint256 harvestTimestamp;
        uint256 harvestQuantityKg;
        uint256 registrationTimestamp;
        string currentStage;
        bool exists;
    }

    mapping(string => HoneyBatch) private batches;
    mapping(string => BatchEvent[]) private batchEvents;
    string[] public batchIds;

    // Smart Contract Events
    event RegistrantAuthorizationUpdated(
        address indexed account,
        bool isAuthorized,
        address indexed updatedBy,
        uint256 timestamp
    );

    event BatchRegistered(
        string indexed batchId,
        string recordHash,
        address indexed beekeeperWallet,
        address indexed registeredBy,
        string honeyVariety,
        uint256 harvestQuantityKg,
        uint256 registrationTimestamp
    );

    event BatchEventAdded(
        string indexed batchId,
        string eventType,
        address indexed actor,
        string actorName,
        string location,
        string metadataHash,
        uint256 timestamp
    );

    modifier onlyAdmin() {
        require(msg.sender == admin, "HoneyChain: caller is not the admin");
        _;
    }

    modifier onlyAuthorized() {
        require(
            msg.sender == admin || authorizedRegistrants[msg.sender],
            "HoneyChain: caller is not an authorized registrant"
        );
        _;
    }

    constructor() {
        admin = msg.sender;
        authorizedRegistrants[msg.sender] = true;
        emit RegistrantAuthorizationUpdated(msg.sender, true, msg.sender, block.timestamp);
    }

    /**
     * @dev Authorize or revoke a wallet address (beekeeper/service account) to register batches.
     */
    function setAuthorizedRegistrant(address _account, bool _isAuthorized) external onlyAdmin {
        require(_account != address(0), "HoneyChain: invalid zero address");
        authorizedRegistrants[_account] = _isAuthorized;
        emit RegistrantAuthorizationUpdated(_account, _isAuthorized, msg.sender, block.timestamp);
    }

    /**
     * @dev Register a new honey batch on Ethereum with its SHA-256 canonical hash.
     * Prevents duplicate batch IDs and restricts access to authorized accounts.
     */
    function registerBatch(
        string memory _batchId,
        string memory _recordHash,
        address _beekeeperWallet,
        string memory _beekeeperName,
        string memory _apiaryId,
        string memory _honeyVariety,
        uint256 _harvestTimestamp,
        uint256 _harvestQuantityKg
    ) external onlyAuthorized {
        require(!batches[_batchId].exists, "HoneyChain: Batch ID already registered");
        require(bytes(_batchId).length > 0, "HoneyChain: Invalid Batch ID");
        require(bytes(_recordHash).length == 64, "HoneyChain: Invalid SHA-256 hash length");

        address assignedWallet = _beekeeperWallet != address(0) ? _beekeeperWallet : msg.sender;

        batches[_batchId] = HoneyBatch({
            batchId: _batchId,
            recordHash: _recordHash,
            beekeeperWallet: assignedWallet,
            registeredBy: msg.sender,
            beekeeperName: _beekeeperName,
            apiaryId: _apiaryId,
            honeyVariety: _honeyVariety,
            harvestTimestamp: _harvestTimestamp,
            harvestQuantityKg: _harvestQuantityKg,
            registrationTimestamp: block.timestamp,
            currentStage: "Harvested",
            exists: true
        });

        batchIds.push(_batchId);

        batchEvents[_batchId].push(
            BatchEvent({
                eventType: "Harvested",
                description: string(
                    abi.encodePacked(
                        "Batch registered on-chain from apiary ",
                        _apiaryId
                    )
                ),
                actor: msg.sender,
                actorName: _beekeeperName,
                location: _apiaryId,
                timestamp: block.timestamp,
                metadataHash: _recordHash
            })
        );

        emit BatchRegistered(
            _batchId,
            _recordHash,
            assignedWallet,
            msg.sender,
            _honeyVariety,
            _harvestQuantityKg,
            block.timestamp
        );

        emit BatchEventAdded(
            _batchId,
            "Harvested",
            msg.sender,
            _beekeeperName,
            _apiaryId,
            _recordHash,
            block.timestamp
        );
    }

    /**
     * @dev Add a supply-chain lifecycle event (Harvested, Processed, Quality Tested, Packaged, Dispatched).
     */
    function addBatchEvent(
        string memory _batchId,
        string memory _eventType,
        string memory _description,
        string memory _actorName,
        string memory _location,
        string memory _metadataHash
    ) external onlyAuthorized {
        require(batches[_batchId].exists, "HoneyChain: Batch does not exist");
        require(_isSupportedEventType(_eventType), "HoneyChain: Unsupported batch event type");

        batches[_batchId].currentStage = _eventType;

        batchEvents[_batchId].push(
            BatchEvent({
                eventType: _eventType,
                description: _description,
                actor: msg.sender,
                actorName: _actorName,
                location: _location,
                timestamp: block.timestamp,
                metadataHash: _metadataHash
            })
        );

        emit BatchEventAdded(
            _batchId,
            _eventType,
            msg.sender,
            _actorName,
            _location,
            _metadataHash,
            block.timestamp
        );
    }

    /**
     * @dev Verify whether a computed SHA-256 hash matches the immutable on-chain record hash.
     */
    function verifyBatch(string memory _batchId, string memory _computedHash)
        external
        view
        returns (
            bool isValid,
            string memory onChainHash,
            address beekeeperWallet,
            uint256 registrationTimestamp,
            string memory currentStage
        )
    {
        require(batches[_batchId].exists, "HoneyChain: Batch does not exist");
        HoneyBatch memory b = batches[_batchId];
        bool matchSuccess = keccak256(abi.encodePacked(b.recordHash)) ==
            keccak256(abi.encodePacked(_computedHash));

        return (
            matchSuccess,
            b.recordHash,
            b.beekeeperWallet,
            b.registrationTimestamp,
            b.currentStage
        );
    }

    /**
     * @dev Retrieve complete batch details stored on-chain.
     */
    function getBatch(string memory _batchId)
        external
        view
        returns (
            string memory batchId,
            string memory recordHash,
            address beekeeperWallet,
            address registeredBy,
            string memory beekeeperName,
            string memory apiaryId,
            string memory honeyVariety,
            uint256 harvestTimestamp,
            uint256 harvestQuantityKg,
            uint256 registrationTimestamp,
            string memory currentStage
        )
    {
        require(batches[_batchId].exists, "HoneyChain: Batch does not exist");
        HoneyBatch memory b = batches[_batchId];
        return (
            b.batchId,
            b.recordHash,
            b.beekeeperWallet,
            b.registeredBy,
            b.beekeeperName,
            b.apiaryId,
            b.honeyVariety,
            b.harvestTimestamp,
            b.harvestQuantityKg,
            b.registrationTimestamp,
            b.currentStage
        );
    }

    /**
     * @dev Get all transparent supply-chain events recorded for a batch.
     */
    function getBatchEvents(string memory _batchId)
        external
        view
        returns (BatchEvent[] memory)
    {
        require(batches[_batchId].exists, "HoneyChain: Batch does not exist");
        return batchEvents[_batchId];
    }

    /**
     * @dev Get total count of registered batches.
     */
    function getBatchCount() external view returns (uint256) {
        return batchIds.length;
    }

    function _isSupportedEventType(string memory _eventType) internal pure returns (bool) {
        bytes32 h = keccak256(abi.encodePacked(_eventType));
        return (
            h == keccak256("Harvested") ||
            h == keccak256("Processed") ||
            h == keccak256("Quality Tested") ||
            h == keccak256("Packaged") ||
            h == keccak256("Dispatched") ||
            h == keccak256("Approved") ||
            h == keccak256("Delivered")
        );
    }
}
